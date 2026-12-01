// Backups: cópia consistente do banco (VACUUM INTO) + imagens, guardadas em DATA_DIR/backups.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { db, DATA_DIR, run, one } from './db.js';

const DIR = path.join(DATA_DIR, 'backups');
const KEEP = Number(process.env.BACKUP_KEEP || 14);

export function backupNow(reason = 'manual') {
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const name = `livros-${stamp}-${reason}`;
  const dbFile = path.join(DIR, `${name}.db`);
  db.exec(`VACUUM INTO '${dbFile.replace(/'/g, "''")}'`);
  let assetsFile = null;
  try {
    assetsFile = path.join(DIR, `${name}-imagens.tar.gz`);
    execFileSync('tar', ['-czf', assetsFile, '-C', DATA_DIR, 'assets']);
  } catch { assetsFile = null; }
  run(`INSERT INTO kv (k, v) VALUES ('last_backup', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`, JSON.stringify({ at: new Date().toISOString(), name, reason }));
  prune();
  return { name, db: path.basename(dbFile), assets: assetsFile && path.basename(assetsFile), size: fs.statSync(dbFile).size };
}
export function listBackups() {
  return fs.readdirSync(DIR).filter((f) => f.endsWith('.db')).sort().reverse().map((f) => ({ name: f.replace(/\.db$/, ''), size: fs.statSync(path.join(DIR, f)).size, at: fs.statSync(path.join(DIR, f)).mtime.toISOString() }));
}
function prune() {
  const auto = listBackups().filter((b) => b.name.endsWith('-diario'));
  for (const b of auto.slice(KEEP)) for (const ext of ['.db', '-imagens.tar.gz']) { try { fs.unlinkSync(path.join(DIR, b.name + ext)); } catch {} }
}
export function lastBackup() { const r = one(`SELECT v FROM kv WHERE k = 'last_backup'`); return r ? JSON.parse(r.v) : null; }
export function backupPath(name) {
  if (!/^[\w-]+$/.test(name)) throw new Error('Nome de backup inválido');
  const p = path.join(DIR, name + '.db'); if (!fs.existsSync(p)) throw new Error('Backup não encontrado'); return p;
}

// Agenda diária (03:30 no fuso do servidor).
export function scheduleDaily() {
  const tick = () => {
    const now = new Date(); const next = new Date(now); next.setHours(3, 30, 0, 0); if (next <= now) next.setDate(next.getDate() + 1);
    setTimeout(() => { try { backupNow('diario'); console.log('[backup] diário concluído'); } catch (e) { console.error('[backup] falhou', e); } tick(); }, next - now).unref();
  };
  tick();
}
