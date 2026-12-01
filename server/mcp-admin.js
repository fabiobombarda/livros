// Conector "Manutenção" para o Claude: diagnosticar, corrigir, testar, publicar e desfazer.
// Acesso limitado à pasta do aplicativo; dados, .git, node_modules e .env ficam fora do alcance de escrita.
import { z } from 'zod';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mountMcp, tool } from './mcp-common.js';
import { one, log, DATA_DIR, DB_PATH } from './db.js';
import { tail } from './logger.js';
import { backupNow, listBackups, lastBackup, backupPath } from './backup.js';

const pexec = promisify(execFile);
const APP_DIR = path.resolve(process.env.APP_DIR || process.cwd());
const STARTED = new Date();
const VIA = 'claude-manutencao';
const BLOCK_WRITE = [/^\.git(\/|$)/, /^node_modules(\/|$)/, /^data(\/|$)/, /(^|\/)\.env/, /^web\/dist(\/|$)/];
const HIDE = new Set(['node_modules', '.git', 'data', 'dist']);

function safe(rel, write = false) {
  const p = path.resolve(APP_DIR, rel || '.');
  if (p !== APP_DIR && !p.startsWith(APP_DIR + path.sep)) throw new Error('Caminho fora da pasta do aplicativo.');
  const r = path.relative(APP_DIR, p).split(path.sep).join('/');
  if (write && BLOCK_WRITE.some((re) => re.test(r))) throw new Error(`Escrita não permitida em ${r}.`);
  if (!write && /(^|\/)\.env/.test(r)) throw new Error('Arquivo de segredos não pode ser lido.');
  return p;
}
async function sh(cmd, args, { timeout = 120000, cwd = APP_DIR } = {}) {
  try { const { stdout, stderr } = await pexec(cmd, args, { cwd, timeout, maxBuffer: 20 * 1024 * 1024, env: { ...process.env, NO_LISTEN: '1', FORCE_COLOR: '0' } }); return { ok: true, out: (stdout + (stderr ? '\n' + stderr : '')).trim() }; }
  catch (e) { return { ok: false, out: ((e.stdout || '') + '\n' + (e.stderr || '') + '\n' + (e.message || '')).trim() }; }
}
const git = (...a) => sh('git', a);
const clip = (s, n = 15000) => (s.length > n ? s.slice(0, n) + `\n… (${s.length - n} caracteres omitidos)` : s);

async function verify({ build = true } = {}) {
  const steps = [];
  const files = [];
  const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (f.endsWith('.js')) files.push(p); } };
  walk(path.join(APP_DIR, 'server'));
  for (const f of files) { const r = await sh(process.execPath, ['--check', f]); if (!r.ok) { steps.push({ etapa: `sintaxe ${path.relative(APP_DIR, f)}`, ok: false, saida: clip(r.out, 4000) }); return { ok: false, steps }; } }
  steps.push({ etapa: `sintaxe (${files.length} arquivos do servidor)`, ok: true });
  const t = await sh('npm', ['test', '--silent'], { timeout: 300000 }); steps.push({ etapa: 'testes automáticos', ok: t.ok, saida: clip(t.out, 6000) });
  if (!t.ok) return { ok: false, steps };
  if (build) { const b = await sh('npm', ['run', 'build', '--silent'], { timeout: 300000 }); steps.push({ etapa: 'compilação da interface', ok: b.ok, saida: clip(b.out, 3000) }); if (!b.ok) return { ok: false, steps }; }
  return { ok: true, steps };
}
function restartSoon() { setTimeout(() => { console.log('[manutenção] reiniciando para aplicar alterações'); process.exit(0); }, 1500).unref(); }

export function mountAdminMcp(app) {
  mountMcp(app, '/mcp-admin', 'maintenance', { name: 'livros-manutencao', instructions: `Manutenção técnica da plataforma Livros (Node.js + SQLite, em Docker na VPS). Pasta do app: ${APP_DIR}.
Fluxo para corrigir: estado_do_sistema → ler_registro → ler_arquivo → (editar com substituir_no_arquivo/escrever_arquivo) → diferencas → verificar → publicar. Publique só com a aprovação explícita do usuário na conversa. Se algo der errado após publicar: voltar_para(commit anterior). Antes de mexer no banco, faça backup_agora.` }, (srv, user) => {
    const reg = (name, description, inputSchema, fn, annotations = {}) => srv.registerTool(name, { description, inputSchema, annotations }, tool(async (a) => { const r = await fn(a); if (!annotations.readOnlyHint) log(user.id, `manutenção: ${name}`, { detail: JSON.stringify(a).slice(0, 300), via: VIA }); return r; }));
    const ro = { readOnlyHint: true };

    reg('estado_do_sistema', 'Saúde geral: no ar desde, versão publicada, uso de disco e memória, tamanho do banco, contagens, último backup, erros recentes.', {}, async () => {
      const head = await git('log', '-1', '--format=%h %ad %s', '--date=iso');
      const dirty = await git('status', '--porcelain');
      let disk = null; try { const s = fs.statfsSync(DATA_DIR); disk = { livre_gb: +(s.bavail * s.bsize / 1e9).toFixed(1), total_gb: +(s.blocks * s.bsize / 1e9).toFixed(1) }; } catch {}
      const errs = tail(2000, 'ERROR').split('\n').filter((l) => l.startsWith(new Date().toISOString().slice(0, 10))).length;
      return { no_ar_desde: STARTED.toISOString(), node: process.version, versao_publicada: head.out, alteracoes_nao_publicadas: dirty.out ? dirty.out.split('\n').length : 0,
        memoria_mb: Math.round(process.memoryUsage().rss / 1e6), memoria_livre_servidor_mb: Math.round(os.freemem() / 1e6), disco: disk,
        banco_mb: +(fs.statSync(DB_PATH).size / 1e6).toFixed(1), usuarios: one('SELECT COUNT(*) c FROM users').c, livros: one('SELECT COUNT(*) c FROM books').c, capitulos: one(`SELECT COUNT(*) c FROM nodes`).c, versoes: one('SELECT COUNT(*) c FROM versions').c,
        ultimo_backup: lastBackup(), erros_hoje: errs };
    }, ro);
    reg('ler_registro', 'Últimas linhas do registro técnico do servidor. nivel: ERROR, WARN ou INFO (opcional).', { linhas: z.number().int().optional(), nivel: z.enum(['ERROR', 'WARN', 'INFO']).optional() }, ({ linhas = 150, nivel }) => clip(tail(Math.min(linhas, 2000), nivel) || '(vazio)', 30000), ro);
    reg('listar_arquivos', 'Lista arquivos de uma pasta do aplicativo.', { pasta: z.string().optional() }, ({ pasta = '.' }) => {
      const base = safe(pasta); return fs.readdirSync(base, { withFileTypes: true }).filter((d) => !HIDE.has(d.name)).map((d) => (d.isDirectory() ? d.name + '/' : `${d.name} (${fs.statSync(path.join(base, d.name)).size} b)`));
    }, ro);
    reg('ler_arquivo', 'Lê um arquivo do aplicativo (com números de linha). de/ate limitam as linhas.', { caminho: z.string(), de: z.number().int().optional(), ate: z.number().int().optional() }, ({ caminho, de = 1, ate }) => {
      const lines = fs.readFileSync(safe(caminho), 'utf8').split('\n'); const end = Math.min(ate || lines.length, lines.length);
      return clip(lines.slice(de - 1, end).map((l, i) => `${String(de + i).padStart(5)}  ${l}`).join('\n'), 60000) + `\n(total: ${lines.length} linhas)`;
    }, ro);
    reg('procurar_no_codigo', 'Procura um texto no código do aplicativo (git grep).', { texto: z.string().min(2) }, async ({ texto }) => clip((await git('grep', '-n', '-I', '-F', texto, '--', '.', ':!package-lock.json')).out || 'nada encontrado', 20000), ro);
    reg('substituir_no_arquivo', 'Troca um trecho exato num arquivo do aplicativo (deve aparecer uma única vez).', { caminho: z.string(), procurar: z.string().min(1), substituir: z.string() }, ({ caminho, procurar, substituir }) => {
      const p = safe(caminho, true); const s = fs.readFileSync(p, 'utf8'); const n = s.split(procurar).length - 1;
      if (n !== 1) throw new Error(n ? `O trecho aparece ${n} vezes; use um trecho maior.` : 'Trecho não encontrado.');
      fs.writeFileSync(p, s.replace(procurar, substituir)); return { ok: true, aviso: 'Alteração ainda não publicada. Rode verificar e depois publicar.' };
    });
    reg('escrever_arquivo', 'Cria ou substitui um arquivo inteiro do aplicativo.', { caminho: z.string(), conteudo: z.string() }, ({ caminho, conteudo }) => {
      const p = safe(caminho, true); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, conteudo); return { ok: true, aviso: 'Ainda não publicado.' };
    });
    reg('diferencas', 'Mostra o que mudou desde a última publicação (git diff).', {}, async () => { const st = await git('status', '--short'); const d = await git('diff'); return clip(`${st.out || 'sem alterações'}\n\n${d.out}`, 40000); }, ro);
    reg('descartar_alteracoes', 'Desfaz todas as alterações não publicadas (volta os arquivos à última publicação).', { confirmar: z.literal('SIM') }, async () => { await git('checkout', '--', '.'); await git('clean', '-fd', '-e', 'data', '-e', 'node_modules'); return { ok: true }; });
    reg('verificar', 'Checa sintaxe, roda os testes automáticos e compila a interface, sem publicar.', { compilar_interface: z.boolean().optional() }, ({ compilar_interface = true }) => verify({ build: compilar_interface }), ro);
    reg('publicar', 'Verifica, registra a versão (commit) e reinicia o sistema com as alterações. Só com aprovação do usuário.', { mensagem: z.string().min(3) }, async ({ mensagem }) => {
      const v = await verify({ build: true }); if (!v.ok) return { publicado: false, motivo: 'A verificação falhou; nada foi publicado.', ...v };
      await git('add', '-A'); const c = await git('commit', '-m', `${mensagem}\n\nPublicado pelo Claude (manutenção)`);
      if (!c.ok && !/nothing to commit/.test(c.out)) return { publicado: false, motivo: clip(c.out, 3000) };
      const h = await git('rev-parse', '--short', 'HEAD'); restartSoon();
      return { publicado: true, commit: h.out, aviso: 'O sistema reinicia em instantes (alguns segundos fora do ar). Confira com estado_do_sistema.' };
    });
    reg('historico_de_publicacoes', 'Últimas publicações (commits).', { quantidade: z.number().int().optional() }, async ({ quantidade = 20 }) => (await git('log', `-${Math.min(quantidade, 100)}`, '--format=%h | %ad | %an | %s', '--date=format:%d/%m/%Y %H:%M')).out, ro);
    reg('voltar_para', 'Volta o código para uma publicação anterior (cria um novo commit com aquele estado) e reinicia.', { commit: z.string().regex(/^[0-9a-f]{6,40}$/) }, async ({ commit }) => {
      const r = await git('checkout', commit, '--', '.'); if (!r.ok) throw new Error(r.out);
      await git('clean', '-fd', '-e', 'data', '-e', 'node_modules');
      const b = await sh('npm', ['run', 'build', '--silent'], { timeout: 300000 });
      await git('add', '-A'); await git('commit', '-m', `Volta para ${commit}\n\nPelo Claude (manutenção)`);
      restartSoon(); return { ok: true, compilacao: b.ok ? 'ok' : clip(b.out, 2000) };
    });
    reg('reiniciar', 'Reinicia o servidor (sem mudar o código).', {}, () => { restartSoon(); return { ok: true }; });
    reg('backup_agora', 'Faz um backup imediato do banco e das imagens.', {}, () => backupNow('manual'));
    reg('listar_backups', 'Lista os backups disponíveis.', {}, () => listBackups(), ro);
    reg('restaurar_backup', 'Restaura o banco a partir de um backup (faz antes um backup do estado atual) e reinicia. Só com aprovação explícita do usuário.', { nome: z.string(), confirmar: z.literal('SIM') }, ({ nome }) => {
      backupPath(nome); const antes = backupNow('antes-de-restaurar');
      fs.writeFileSync(path.join(DATA_DIR, 'restore-pending'), nome); restartSoon();
      return { ok: true, backup_do_estado_atual: antes.name, aviso: 'O sistema reinicia e volta com os dados do backup escolhido.' };
    });
  });
}
