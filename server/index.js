// Livros — Improbabilis Labs — servidor web.
import './logger.js';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { one, run, all, log, DATA_DIR } from './db.js';
import * as A from './auth.js';
import * as S from './service.js';
import { subscribe, unsubscribe, setFocus, presence } from './events.js';
import { scheduleDaily } from './backup.js';
import { mountBooksMcp } from './mcp-books.js';
import { mountAdminMcp } from './mcp-admin.js';
import { exportDocx } from './export.js';
import { Worker } from 'node:worker_threads';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const SECURE = process.env.COOKIE_SECURE !== '0' && process.env.NODE_ENV === 'production';
export const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'same-origin'); res.setHeader('X-Frame-Options', 'SAMEORIGIN'); next(); });

// Conectores do Claude (antes do parser JSON genérico; usam token próprio).
mountBooksMcp(app);
mountAdminMcp(app);

app.use('/api', express.json({ limit: '60mb' }));
const ip = (req) => req.ip;
const wrap = (fn) => async (req, res) => {
  try { const r = await fn(req, res); if (!res.headersSent) res.json(r ?? { ok: true }); }
  catch (e) {
    if (e instanceof S.HttpError) return res.status(e.status).json({ error: e.message, current: e.current });
    console.error(`${req.method} ${req.originalUrl}`, e); res.status(500).json({ error: 'Erro interno. O problema foi registrado.' });
  }
};
const auth = (req, res, next) => { const u = A.sessionUser(req); if (!u) return res.status(401).json({ error: 'Faça login.' }); req.user = u; next(); };
// Proteção contra envio de formulários de outros sites.
app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const o = req.headers.origin; if (o && new URL(o).host !== req.headers.host) return res.status(403).json({ error: 'Origem não permitida.' });
  }
  next();
});

// ---------- configuração inicial e login
app.get('/api/setup', wrap(() => ({ needed: one('SELECT COUNT(*) c FROM users WHERE is_bot = 0').c === 0 })));
app.post('/api/setup', wrap((req, res) => {
  if (one('SELECT COUNT(*) c FROM users WHERE is_bot = 0').c > 0) throw new S.HttpError(403, 'O sistema já foi configurado.');
  const { name, email, password } = req.body || {};
  if (!name || !email || !password || password.length < 8) throw new S.HttpError(400, 'Preencha nome, e-mail e uma senha com pelo menos 8 caracteres.');
  const r = run('INSERT INTO users (name, email, pass_hash, is_admin, color) VALUES (?,?,?,1,?)', name.trim(), email.trim().toLowerCase(), A.hashPassword(password), '#C2410C');
  log(Number(r.lastInsertRowid), 'configurou o sistema', { ip: ip(req) });
  res.setHeader('Set-Cookie', A.cookieHeader(A.createSession(Number(r.lastInsertRowid), ip(req)), SECURE));
  return { ok: true };
}));
app.post('/api/login', wrap((req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase(); const key = `${ip(req)}|${email}`;
  if (!A.loginAllowed(key)) throw new S.HttpError(429, 'Muitas tentativas. Aguarde 15 minutos.');
  const u = one('SELECT * FROM users WHERE email = ? AND is_bot = 0', email);
  if (!u || !u.active || !A.checkPassword(String(req.body?.password || ''), u.pass_hash)) { A.loginFailed(key); throw new S.HttpError(401, 'E-mail ou senha incorretos.'); }
  A.loginOk(key);
  run(`UPDATE users SET last_login = datetime('now') WHERE id = ?`, u.id);
  log(u.id, 'entrou na plataforma', { ip: ip(req) });
  res.setHeader('Set-Cookie', A.cookieHeader(A.createSession(u.id, ip(req)), SECURE));
  return { user: S.me(u) };
}));
app.post('/api/logout', wrap((req, res) => { A.destroySession(A.sessionToken(req)); res.setHeader('Set-Cookie', A.cookieHeader(null, SECURE)); return { ok: true }; }));
app.get('/api/me', auth, wrap((req) => ({ user: S.me(req.user) })));

// ---------- pessoas
app.get('/api/users', auth, wrap((req) => S.listUsers(req.user)));
app.post('/api/users', auth, wrap((req) => S.createUser(req.user, req.body || {}, A.hashPassword)));
app.patch('/api/users/:id', auth, wrap((req) => S.updateUser(req.user, +req.params.id, req.body || {}, A.hashPassword)));
app.get('/api/users/:id/changes', auth, wrap((req) => S.userChanges(req.user, +req.params.id, { before: req.query.before ? +req.query.before : null })));
app.get('/api/tokens', auth, wrap((req) => { if (!req.user.is_admin) throw new S.HttpError(403, 'Só o administrador.'); return all('SELECT t.id, t.name, t.scope, t.created_at, t.last_used, t.revoked, u.name AS user_name, u.id AS user_id FROM api_tokens t JOIN users u ON u.id = t.user_id ORDER BY t.id DESC'); }));
app.post('/api/tokens', auth, wrap((req) => {
  if (!req.user.is_admin) throw new S.HttpError(403, 'Só o administrador.');
  const { user_id, name, scope } = req.body || {};
  const u = one('SELECT * FROM users WHERE id = ?', user_id); if (!u) throw new S.HttpError(404, 'Participante não encontrado.');
  if (scope === 'maintenance' && !u.is_bot) throw new S.HttpError(400, 'A chave de manutenção é só para o participante do Claude.');
  const token = A.createApiToken(u.id, name || (scope === 'maintenance' ? 'Manutenção' : 'Livros'), scope === 'maintenance' ? 'maintenance' : 'books');
  log(req.user.id, 'criou chave de conector', { detail: `${u.name} — ${scope}` });
  return { token };
}));
app.delete('/api/tokens/:id', auth, wrap((req) => { if (!req.user.is_admin) throw new S.HttpError(403, 'Só o administrador.'); run('UPDATE api_tokens SET revoked = 1 WHERE id = ?', +req.params.id); log(req.user.id, 'revogou chave de conector', { detail: req.params.id }); }));

// ---------- livros
app.get('/api/books', auth, wrap((req) => S.listBooks(req.user)));
app.post('/api/books', auth, wrap((req) => S.createBook(req.user, req.body || {})));
app.get('/api/books/:id', auth, wrap((req) => S.getBook(req.user, +req.params.id)));
app.patch('/api/books/:id', auth, wrap((req) => S.updateBook(req.user, +req.params.id, req.body || {})));
app.delete('/api/books/:id', auth, wrap((req) => S.deleteBook(req.user, +req.params.id)));
app.get('/api/books/:id/full', auth, wrap((req) => S.fullBook(req.user, +req.params.id)));
app.put('/api/books/:id/members/:uid', auth, wrap((req) => S.setMember(req.user, +req.params.id, +req.params.uid, req.body?.role)));
app.put('/api/books/:id/members/:uid/func', auth, wrap((req) => S.setMemberFunc(req.user, +req.params.id, +req.params.uid, req.body?.func)));
app.put('/api/books/:id/members/:uid/chapters', auth, wrap((req) => S.setUserChapters(req.user, +req.params.id, +req.params.uid, req.body?.nodeIds || [])));
app.post('/api/books/:id/nodes', auth, wrap((req) => S.createNode(req.user, +req.params.id, req.body || {})));
app.put('/api/books/:id/order', auth, wrap((req) => S.reorder(req.user, +req.params.id, req.body?.order || [])));
app.post('/api/books/:id/meta', auth, wrap((req) => S.bulkMeta(req.user, +req.params.id, req.body || {})));
app.post('/api/books/:id/import', auth, wrap((req) => S.importItems(req.user, +req.params.id, req.body?.items || [], req.body?.fileName)));
app.post('/api/import/docx', auth, express.raw({ type: () => true, limit: '200mb' }), wrap(async (req) => {
  const can = req.user.is_admin || one(`SELECT 1 FROM books WHERE owner_id = ?`, req.user.id);
  if (!can) throw new S.HttpError(403, 'Só o organizador importa arquivos.');
  if (!req.body?.length) throw new S.HttpError(400, 'Arquivo vazio.');
  const r = await new Promise((resolve, reject) => {
    const w = new Worker(new URL('./docx-worker.js', import.meta.url), { workerData: { buf: req.body, assetsDir: path.join(DATA_DIR, 'assets') } });
    w.once('message', resolve); w.once('error', reject); w.once('exit', (c) => c && reject(new Error('conversão interrompida')));
  });
  if (!r.ok) throw new S.HttpError(400, 'Não consegui ler este arquivo. Ele é um .docx do Word?');
  for (const a of r.assets) run('INSERT OR IGNORE INTO assets (book_id, key, mime, size, created_by) VALUES (NULL,?,?,?,?)', a.key, a.mime, a.size, req.user.id);
  log(req.user.id, 'converteu arquivo Word', { detail: `${r.items.length} itens` });
  return { items: r.items, splits: r.splits, split: r.split, stats: r.stats, title: r.title, page: r.page };
}));
app.get('/api/books/:id/search', auth, wrap((req) => S.search(req.user, +req.params.id, req.query.q)));
app.get('/api/books/:id/terms', auth, wrap((req) => S.listTerms(req.user, +req.params.id)));
app.put('/api/books/:id/terms', auth, wrap((req) => S.saveTerms(req.user, +req.params.id, req.body?.terms || [], !!req.body?.replace)));
app.delete('/api/books/:id/terms/:tid', auth, wrap((req) => S.deleteTerm(req.user, +req.params.id, +req.params.tid)));
app.get('/api/books/:id/activity', auth, wrap((req) => S.activity(req.user, { bookId: +req.params.id, userId: req.query.user ? +req.query.user : null })));
app.get('/api/activity', auth, wrap((req) => S.activity(req.user, { userId: req.query.user ? +req.query.user : null })));
app.get('/api/books/:id/export.docx', auth, async (req, res) => {
  try { const { buffer, filename } = await exportDocx(req.user, +req.params.id); res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'); res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`); res.end(buffer); }
  catch (e) { if (e instanceof S.HttpError) return res.status(e.status).json({ error: e.message }); console.error('export.docx', e); res.status(500).json({ error: 'Falha ao gerar o Word.' }); }
});

// Tempo real (presença e alterações)
app.get('/api/books/:id/events', auth, (req, res) => {
  const bookId = +req.params.id;
  try { S.requireView(req.user, bookId); } catch (e) { return res.status(403).end(); }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write(': ok\n\n');
  const s = subscribe(bookId, req.user, res);
  req.on('close', () => unsubscribe(bookId, s));
});
app.post('/api/books/:id/focus', auth, wrap((req) => { S.requireView(req.user, +req.params.id); setFocus(+req.params.id, req.user.id, req.body?.nodeId ?? null, req.body?.editing); return presence(+req.params.id); }));

// ---------- capítulos
app.get('/api/nodes/:id', auth, wrap((req) => S.getNode(req.user, +req.params.id)));
app.put('/api/nodes/:id', auth, wrap((req) => S.saveNode(req.user, +req.params.id, req.body || {})));
app.patch('/api/nodes/:id', auth, wrap((req) => S.updateNodeProps(req.user, +req.params.id, req.body || {})));
app.delete('/api/nodes/:id', auth, wrap((req) => S.deleteNode(req.user, +req.params.id)));
app.put('/api/nodes/:id/editors', auth, wrap((req) => S.setChapterEditors(req.user, +req.params.id, req.body?.userIds || [])));
app.get('/api/nodes/:id/versions', auth, wrap((req) => S.listVersions(req.user, +req.params.id)));
app.get('/api/versions/:id', auth, wrap((req) => S.getVersion(req.user, +req.params.id)));
app.delete('/api/versions/:id', auth, wrap((req) => S.deleteVersion(req.user, +req.params.id)));
app.post('/api/versions/:id/restore', auth, wrap((req) => S.restoreVersion(req.user, +req.params.id)));
app.get('/api/nodes/:id/notes', auth, wrap((req) => S.listNotes(req.user, +req.params.id)));
app.post('/api/nodes/:id/notes', auth, wrap((req) => S.addNote(req.user, +req.params.id, req.body || {})));
app.patch('/api/notes/:id', auth, wrap((req) => S.updateNote(req.user, +req.params.id, req.body || {})));
app.delete('/api/notes/:id', auth, wrap((req) => S.deleteNote(req.user, +req.params.id)));

// ---------- imagens
const MIME = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
app.post('/api/books/:id/assets', auth, express.raw({ type: () => true, limit: '20mb' }), wrap((req) => {
  const bookId = +req.params.id; S.requireView(req.user, bookId);
  const mime = String(req.headers['content-type'] || '').split(';')[0]; const ext = MIME[mime];
  if (!ext || mime === 'image/svg+xml') throw new S.HttpError(400, 'Formato de imagem não aceito (use PNG, JPG, GIF ou WEBP).');
  const buf = req.body; if (!buf?.length) throw new S.HttpError(400, 'Arquivo vazio.');
  const key = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32) + '.' + ext;
  const file = path.join(DATA_DIR, 'assets', key);
  if (!fs.existsSync(file)) fs.writeFileSync(file, buf);
  run('INSERT OR IGNORE INTO assets (book_id, key, mime, size, created_by) VALUES (?,?,?,?,?)', bookId, key, mime, buf.length, req.user.id);
  return { url: `/assets/${key}` };
}));
app.get('/assets/:key', (req, res) => {
  const u = A.sessionUser(req); if (!u) return res.status(401).end();
  const a = one('SELECT * FROM assets WHERE key = ?', req.params.key); if (!a) return res.status(404).end();
  if (a.book_id && !S.bookRole(u, a.book_id)) return res.status(403).end();
  res.setHeader('Content-Type', a.mime); res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
  fs.createReadStream(path.join(DATA_DIR, 'assets', a.key)).pipe(res);
});

app.get('/healthz', (req, res) => { try { one('SELECT 1'); res.json({ ok: true }); } catch { res.status(500).json({ ok: false }); } });

// ---------- interface (web/dist)
const DIST = path.resolve(__dirname, '../web/dist');
app.use(express.static(DIST, { index: false, maxAge: '1h', setHeaders: (res, p) => { if (p.includes('/static/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); } }));
app.get(/^\/(?!api\/|assets\/|mcp).*/, (req, res) => {
  const f = path.join(DIST, 'index.html');
  if (fs.existsSync(f)) { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(f); } else res.status(503).send('Interface ainda não compilada (npm run build).');
});

if (process.env.NO_LISTEN !== '1') {
  app.listen(PORT, () => console.log(`[livros] no ar na porta ${PORT} — dados em ${DATA_DIR}`));
  if (process.env.NODE_ENV === 'production') scheduleDaily();
}
