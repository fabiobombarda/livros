// Registro técnico (erros e eventos do servidor) em DATA_DIR/logs/app.log, lido pelo conector de manutenção.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './db.js';

const DIR = path.join(DATA_DIR, 'logs'); fs.mkdirSync(DIR, { recursive: true });
export const LOG_FILE = path.join(DIR, 'app.log');
const MAX = 5 * 1024 * 1024;

function write(level, args) {
  const line = `${new Date().toISOString()} ${level} ${args.map((a) => (a instanceof Error ? a.stack : typeof a === 'string' ? a : JSON.stringify(a))).join(' ')}\n`;
  try {
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > MAX) fs.renameSync(LOG_FILE, LOG_FILE + '.1');
    fs.appendFileSync(LOG_FILE, line);
  } catch {}
}
const orig = { log: console.log, warn: console.warn, error: console.error };
console.log = (...a) => { orig.log(...a); write('INFO', a); };
console.warn = (...a) => { orig.warn(...a); write('WARN', a); };
console.error = (...a) => { orig.error(...a); write('ERROR', a); };
process.on('uncaughtException', (e) => { console.error('uncaughtException', e); });
process.on('unhandledRejection', (e) => { console.error('unhandledRejection', e); });

export function tail(lines = 200, level = null) {
  let txt = '';
  try { txt = fs.readFileSync(LOG_FILE, 'utf8'); } catch { return ''; }
  let arr = txt.split('\n').filter(Boolean);
  if (level) arr = arr.filter((l) => l.includes(` ${level.toUpperCase()} `) || (level.toUpperCase() === 'ERROR' && /\bat .+:\d+:\d+/.test(l)));
  return arr.slice(-lines).join('\n');
}
