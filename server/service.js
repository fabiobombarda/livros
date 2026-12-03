// Regras do sistema: permissões, livros, capítulos, versões, notas, índice, importação.
// Usado pelas rotas da web e pelos conectores do Claude (mesmas regras para todos).
import { db, one, all, run, tx, json, log } from './db.js';
import { clean, wordCount, headingsOf, stripTags } from './html.js';
import { emit } from './events.js';

export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const deny = (m = 'Sem permissão para esta ação.') => { throw new HttpError(403, m); };
const notFound = (m = 'Não encontrado.') => { throw new HttpError(404, m); };

export const DEFAULT_SETTINGS = {
  format: 'a4', pageW: 210, pageH: 297, font: 'Source Serif 4', fontSize: 12, lineHeight: 1.3, margins: 'normal',
  marginsMm: { top: 20, right: 20, bottom: 20, left: 20 },
  toc: true, tocDepth: 1, chapterNewPage: true, oddStart: false,
  header: { show: true, left: '{livro}', right: '{capitulo}' },
  footer: { show: true, text: '', pageNumbers: true },
  meta: { show: true, band: true, fields: ['version', 'elaborated', 'next_review', 'authors', 'editors', 'reviewers'] },
  bandColors: { code: '#2E7D8C', title: '#1F3A5F' },
  index: { show: true, title: 'Índice remissivo' },
  authorsLine: true,
};
const merge = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' ? merge(a[k], v) : v; return o; };
export const bookSettings = (b) => merge(DEFAULT_SETTINGS, json(b.settings));

// ---------- permissões
export function bookRole(user, bookId) {
  const b = one('SELECT owner_id FROM books WHERE id = ?', bookId);
  if (!b) return null;
  if (b.owner_id === user.id) return 'owner';
  if (user.is_admin) return 'admin';
  const m = one('SELECT role FROM book_members WHERE book_id = ? AND user_id = ?', bookId, user.id);
  return m ? m.role : null;
}
const manages = (r) => r === 'owner' || r === 'admin';
export function requireView(user, bookId) { const r = bookRole(user, bookId); if (!r) deny('Você não participa deste livro.'); return r; }
export function requireManage(user, bookId) { const r = bookRole(user, bookId); if (!manages(r)) deny('Só o organizador do livro pode fazer isto.'); return r; }
export function canEditNode(user, node, role = bookRole(user, node.book_id)) {
  if (manages(role) || role === 'editor_all') return true;
  if (role === 'editor_some' && node.kind === 'chapter') return !!one('SELECT 1 FROM chapter_editors WHERE node_id = ? AND user_id = ?', node.id, user.id);
  return false;
}
function nodeOr404(id) { const n = one('SELECT * FROM nodes WHERE id = ?', id); if (!n) notFound('Capítulo não encontrado.'); return n; }

// ---------- usuários
const pubUser = (u) => u && ({ id: u.id, name: u.name, title: u.title || '', specialty: u.specialty || '', email: u.email, is_admin: !!u.is_admin, is_bot: !!u.is_bot, active: !!u.active, color: u.color, last_login: u.last_login, created_at: u.created_at });
export const me = (u) => pubUser(u);
const PALETTE = ['#C2410C', '#1F3A5F', '#2E7D8C', '#5A4B8C', '#7A6A2E', '#8C3B5A', '#2E6FA8', '#4E7D3A'];
export function listUsers(user) {
  const rows = all('SELECT * FROM users ORDER BY is_bot, name');
  if (user.is_admin) return rows.map(pubUser);
  return rows.filter((u) => u.active).map((u) => ({ id: u.id, name: u.name, title: u.title || '', specialty: u.specialty || '', color: u.color, is_bot: !!u.is_bot }));
}
export function createUser(actor, { name, email, password, is_admin = false, is_bot = false, title = '', specialty = '' }, hashPassword) {
  if (!actor.is_admin) deny('Só o administrador cria participantes.');
  name = String(name || '').trim(); email = String(email || '').trim().toLowerCase();
  if (!name || !email) throw new HttpError(400, 'Nome e e-mail são obrigatórios.');
  if (!is_bot && (!password || password.length < 8)) throw new HttpError(400, 'A senha precisa ter pelo menos 8 caracteres.');
  if (one('SELECT 1 FROM users WHERE email = ?', email)) throw new HttpError(409, 'Já existe alguém com este e-mail.');
  const n = one('SELECT COUNT(*) c FROM users').c;
  const r = run('INSERT INTO users (name, email, pass_hash, is_admin, is_bot, color) VALUES (?,?,?,?,?,?)', name, email, is_bot ? null : hashPassword(password), is_admin ? 1 : 0, is_bot ? 1 : 0, PALETTE[n % PALETTE.length]);
  run('UPDATE users SET title = ?, specialty = ? WHERE id = ?', String(title || '').trim() || null, String(specialty || '').trim() || null, r.lastInsertRowid);
  log(actor.id, 'criou participante', { detail: `${name} <${email}>` });
  return pubUser(one('SELECT * FROM users WHERE id = ?', r.lastInsertRowid));
}
export function updateUser(actor, id, patch, hashPassword) {
  const u = one('SELECT * FROM users WHERE id = ?', id); if (!u) notFound();
  const self = actor.id === u.id;
  if (!actor.is_admin && !self) deny();
  if (patch.name != null) run('UPDATE users SET name = ? WHERE id = ?', String(patch.name).trim(), id);
  if (patch.title !== undefined) run('UPDATE users SET title = ? WHERE id = ?', String(patch.title || '').trim() || null, id);
  if (patch.specialty !== undefined) run('UPDATE users SET specialty = ? WHERE id = ?', String(patch.specialty || '').trim() || null, id);
  if (patch.password != null) {
    if (String(patch.password).length < 8) throw new HttpError(400, 'A senha precisa ter pelo menos 8 caracteres.');
    run('UPDATE users SET pass_hash = ? WHERE id = ?', hashPassword(patch.password), id);
    run('DELETE FROM sessions WHERE user_id = ?', id);
    log(actor.id, self ? 'trocou a própria senha' : 'redefiniu a senha', { detail: u.name });
  }
  if (actor.is_admin && !self) {
    if (patch.active != null) { run('UPDATE users SET active = ? WHERE id = ?', patch.active ? 1 : 0, id); if (!patch.active) run('DELETE FROM sessions WHERE user_id = ?', id); log(actor.id, patch.active ? 'reativou acesso' : 'bloqueou acesso', { detail: u.name }); }
    if (patch.is_admin != null) run('UPDATE users SET is_admin = ? WHERE id = ?', patch.is_admin ? 1 : 0, id);
    if (patch.email != null) run('UPDATE users SET email = ? WHERE id = ?', String(patch.email).trim().toLowerCase(), id);
  }
  return pubUser(one('SELECT * FROM users WHERE id = ?', id));
}

// ---------- livros
export function listBooks(user) {
  const rows = user.is_admin ? all('SELECT * FROM books ORDER BY updated_at DESC')
    : all('SELECT b.* FROM books b LEFT JOIN book_members m ON m.book_id = b.id AND m.user_id = ? WHERE b.owner_id = ? OR m.user_id IS NOT NULL ORDER BY b.updated_at DESC', user.id, user.id);
  return rows.map((b) => {
    const s = one(`SELECT COUNT(*) FILTER (WHERE kind='chapter') chapters, COALESCE(SUM(word_count),0) words, MAX(updated_at) last FROM nodes WHERE book_id = ?`, b.id);
    const last = one('SELECT n.updated_at, u.name FROM nodes n LEFT JOIN users u ON u.id = n.updated_by WHERE n.book_id = ? ORDER BY n.updated_at DESC LIMIT 1', b.id);
    const people = all(`SELECT u.id, u.name, u.color FROM users u WHERE u.id = ? OR u.id IN (SELECT user_id FROM book_members WHERE book_id = ?)`, b.owner_id, b.id);
    return { id: b.id, title: b.title, subtitle: b.subtitle, owner_id: b.owner_id, role: bookRole(user, b.id), chapters: s.chapters, words: s.words, last_edit: last ? { at: last.updated_at, by: last.name } : null, people, updated_at: b.updated_at };
  });
}
export function createBook(user, { title, subtitle }) {
  if (!user.is_admin) deny('Só o administrador cria livros.');
  title = String(title || '').trim(); if (!title) throw new HttpError(400, 'Dê um título ao livro.');
  const r = run('INSERT INTO books (title, subtitle, owner_id) VALUES (?,?,?)', title, subtitle || null, user.id);
  log(user.id, 'criou livro', { bookId: Number(r.lastInsertRowid), detail: title });
  return getBook(user, Number(r.lastInsertRowid));
}
export function getBook(user, id) {
  const b = one('SELECT * FROM books WHERE id = ?', id); if (!b) notFound('Livro não encontrado.');
  const role = requireView(user, id);
  const nodes = all('SELECT id, parent_id, kind, label, title, position, meta, headings, word_count, rev, updated_at, updated_by FROM nodes WHERE book_id = ? ORDER BY position, id', id);
  const editorsRows = all('SELECT ce.node_id, ce.user_id FROM chapter_editors ce JOIN nodes n ON n.id = ce.node_id WHERE n.book_id = ?', id);
  const editors = {}; for (const r of editorsRows) (editors[r.node_id] ||= []).push(r.user_id);
  const members = all(`SELECT u.id, u.name, u.title, u.specialty, u.color, u.is_bot, m.role, m.func FROM book_members m JOIN users u ON u.id = m.user_id WHERE m.book_id = ? ORDER BY u.name`, id);
  const owner = { ...one('SELECT id, name, title, specialty, color FROM users WHERE id = ?', b.owner_id), func: b.owner_func || 'Editor' };
  return {
    id: b.id, title: b.title, subtitle: b.subtitle, owner, role, canManage: manages(role), settings: bookSettings(b),
    members, created_at: b.created_at, updated_at: b.updated_at,
    nodes: nodes.map((n) => ({ ...n, meta: json(n.meta), headings: json(n.headings, []), editors: editors[n.id] || [], canEdit: canEditNode(user, { ...n, book_id: id }, role) })),
  };
}
export function updateBook(user, id, { title, subtitle, settings }) {
  requireManage(user, id);
  const b = one('SELECT * FROM books WHERE id = ?', id);
  if (title != null) run('UPDATE books SET title = ? WHERE id = ?', String(title).trim() || b.title, id);
  if (subtitle !== undefined) run('UPDATE books SET subtitle = ? WHERE id = ?', subtitle || null, id);
  if (settings) run('UPDATE books SET settings = ? WHERE id = ?', JSON.stringify(merge(json(b.settings), settings)), id);
  run(`UPDATE books SET updated_at = datetime('now') WHERE id = ?`, id);
  emit(id, 'book', { id });
  return getBook(user, id);
}
export function deleteBook(user, id) {
  const r = bookRole(user, id); if (r !== 'owner' && !user.is_admin) deny();
  const b = one('SELECT title FROM books WHERE id = ?', id);
  run('DELETE FROM books WHERE id = ?', id); log(user.id, 'apagou livro', { detail: b?.title });
}
export function setMemberFunc(user, bookId, userId, func) {
  requireManage(user, bookId);
  const f = String(func || '').trim().slice(0, 60) || null;
  const b = one('SELECT owner_id FROM books WHERE id = ?', bookId);
  if (b.owner_id === userId) run('UPDATE books SET owner_func = ? WHERE id = ?', f, bookId);
  else run('UPDATE book_members SET func = ? WHERE book_id = ? AND user_id = ?', f, bookId, userId);
  emit(bookId, 'book', { id: bookId });
}
export function setMember(user, bookId, userId, role) {
  requireManage(user, bookId);
  const u = one('SELECT name FROM users WHERE id = ?', userId); if (!u) notFound();
  if (!role || role === 'none') { run('DELETE FROM book_members WHERE book_id = ? AND user_id = ?', bookId, userId); run('DELETE FROM chapter_editors WHERE user_id = ? AND node_id IN (SELECT id FROM nodes WHERE book_id = ?)', userId, bookId); }
  else { if (!['viewer', 'editor_some', 'editor_all'].includes(role)) throw new HttpError(400, 'Papel inválido.'); run('INSERT INTO book_members (book_id, user_id, role) VALUES (?,?,?) ON CONFLICT(book_id, user_id) DO UPDATE SET role = excluded.role', bookId, userId, role); }
  const label = { none: 'retirou do livro', viewer: 'deu acesso de leitura', editor_some: 'deu edição em capítulos escolhidos', editor_all: 'deu edição no livro todo' }[role || 'none'];
  log(user.id, label, { bookId, detail: u.name }); emit(bookId, 'book', { id: bookId });
}
export function setChapterEditors(user, nodeId, userIds) {
  const n = nodeOr404(nodeId); requireManage(user, n.book_id);
  tx(() => { run('DELETE FROM chapter_editors WHERE node_id = ?', nodeId); for (const uid of userIds) run('INSERT OR IGNORE INTO chapter_editors (node_id, user_id) VALUES (?,?)', nodeId, uid); });
  log(user.id, 'alterou quem edita o capítulo', { bookId: n.book_id, nodeId, detail: n.title }); emit(n.book_id, 'book', { id: n.book_id });
}
export function setUserChapters(user, bookId, userId, nodeIds) {
  requireManage(user, bookId);
  tx(() => {
    run('DELETE FROM chapter_editors WHERE user_id = ? AND node_id IN (SELECT id FROM nodes WHERE book_id = ?)', userId, bookId);
    for (const nid of nodeIds) { const n = one('SELECT id FROM nodes WHERE id = ? AND book_id = ?', nid, bookId); if (n) run('INSERT OR IGNORE INTO chapter_editors (node_id, user_id) VALUES (?,?)', nid, userId); }
  });
  const u = one('SELECT name FROM users WHERE id = ?', userId);
  log(user.id, 'alterou os capítulos editáveis', { bookId, detail: `${u?.name}: ${nodeIds.length} capítulo(s)` }); emit(bookId, 'book', { id: bookId });
}

// ---------- capítulos e partes
export function createNode(user, bookId, { kind = 'chapter', title, parent_id = null, after = null, content = '', meta = {} }, via = 'web') {
  const role = requireView(user, bookId);
  if (!(manages(role) || role === 'editor_all')) deny('Só o organizador (ou quem edita o livro todo) cria capítulos.');
  title = String(title || '').trim() || (kind === 'part' ? 'Nova seção' : 'Novo capítulo');
  let pos;
  if (after) { const a = one('SELECT position FROM nodes WHERE id = ? AND book_id = ?', after, bookId); const nx = a && one('SELECT position FROM nodes WHERE book_id = ? AND position > ? ORDER BY position LIMIT 1', bookId, a.position); pos = a ? (nx ? (a.position + nx.position) / 2 : a.position + 10) : null; }
  if (pos == null) pos = (one('SELECT MAX(position) m FROM nodes WHERE book_id = ?', bookId).m || 0) + 10;
  const html = clean(content);
  const r = run(`INSERT INTO nodes (book_id, parent_id, kind, title, position, content, meta, headings, word_count, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    bookId, parent_id, kind, title, pos, html, JSON.stringify(meta || {}), JSON.stringify(headingsOf(html)), wordCount(html), user.id);
  const id = Number(r.lastInsertRowid);
  if (html) run(`INSERT INTO versions (node_id, rev, title, content, meta, author_id, kind, label, word_count) VALUES (?,?,?,?,?,?,?,?,?)`, id, 1, title, html, JSON.stringify(meta || {}), user.id, 'create', 'Criação', wordCount(html));
  log(user.id, kind === 'part' ? 'criou seção' : 'criou capítulo', { bookId, nodeId: id, detail: title, via });
  touchBook(bookId); emit(bookId, 'outline', { by: user.name });
  return getNode(user, id);
}
const touchBook = (id) => run(`UPDATE books SET updated_at = datetime('now') WHERE id = ?`, id);
export function getNode(user, id) {
  const n = nodeOr404(id); const role = requireView(user, n.book_id);
  const by = n.updated_by ? one('SELECT name FROM users WHERE id = ?', n.updated_by) : null;
  return { ...n, meta: json(n.meta), headings: json(n.headings, []), canEdit: canEditNode(user, n, role), updated_by_name: by?.name || null,
    editors: all('SELECT user_id FROM chapter_editors WHERE node_id = ?', id).map((r) => r.user_id) };
}
// Salvar: verifica conflito (rev), grava, e registra a versão.
// Salvamentos automáticos da mesma pessoa em até 10 min se juntam numa só versão; "Salvar versão" sempre cria uma nova.
export function saveNode(user, id, { content, title, meta, rev, explicit = false, label = null, kind = null, merge = false }, via = 'web') {
  const n = nodeOr404(id);
  const role = bookRole(user, n.book_id);
  if (!canEditNode(user, n, role)) deny('Você não tem permissão para editar este capítulo.');
  // dados do capítulo (editores, revisores, revisões, o que aparece impresso): só o organizador decide
  if (meta != null && !manages(role) && JSON.stringify({ ...json(n.meta), ...meta }) !== JSON.stringify(json(n.meta))) deny('Só o organizador do livro altera os dados do capítulo.');
  if (rev != null && Number(rev) !== n.rev) { const cur = getNode(user, id); throw Object.assign(new HttpError(409, `Este capítulo foi alterado por ${cur.updated_by_name || 'outra pessoa'} enquanto você editava.`), { current: cur }); }
  const html = content != null ? clean(content) : n.content;
  const newTitle = title != null ? (String(title).trim() || n.title) : n.title;
  const newMeta = meta != null ? JSON.stringify({ ...json(n.meta), ...meta }) : n.meta;
  const changed = html !== n.content || newTitle !== n.title || newMeta !== n.meta;
  if (!changed && !explicit) return getNode(user, id);
  const wc = wordCount(html);
  const newRev = n.rev + 1; let merged = false;
  tx(() => {
    run(`UPDATE nodes SET content = ?, title = ?, meta = ?, headings = ?, word_count = ?, rev = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`,
      html, newTitle, newMeta, JSON.stringify(headingsOf(html)), wc, newRev, user.id, id);
    const last = one('SELECT * FROM versions WHERE node_id = ? ORDER BY id DESC LIMIT 1', id);
    const recent = last && last.author_id === user.id && last.kind === 'auto' && !explicit && !kind && one(`SELECT (julianday('now') - julianday(?)) * 1440 AS m`, last.created_at).m < 10;
    // várias trocas seguidas com a mesma descrição (ex.: revisão feita em partes) viram uma só versão
    merged = !!(merge && label && last && last.author_id === user.id && last.kind === 'save' && last.label === label && one(`SELECT (julianday('now') - julianday(COALESCE(?, ?))) * 1440 AS m`, last.updated_at, last.created_at).m < 30);
    if (recent || merged) run(`UPDATE versions SET rev = ?, title = ?, content = ?, meta = ?, word_count = ?, updated_at = datetime('now') WHERE id = ?`, newRev, newTitle, html, newMeta, wc, last.id);
    else run(`INSERT INTO versions (node_id, rev, title, content, meta, author_id, kind, label, word_count) VALUES (?,?,?,?,?,?,?,?,?)`, id, newRev, newTitle, html, newMeta, user.id, kind || (explicit ? 'save' : 'auto'), label, wc);
  });
  if (!merged) log(user.id, explicit ? 'salvou versão' : 'salvou', { bookId: n.book_id, nodeId: id, detail: `${newTitle}${label ? ' — ' + label : ''}`, via });
  touchBook(n.book_id);
  emit(n.book_id, 'node', { id, rev: newRev, by: user.name, byId: user.id, title: newTitle });
  return getNode(user, id);
}
export function updateNodeProps(user, id, { title, parent_id, position, label }) {
  const n = nodeOr404(id); requireManage(user, n.book_id);
  if (title != null) return saveNode(user, id, { title });
  if (parent_id !== undefined) run('UPDATE nodes SET parent_id = ? WHERE id = ?', parent_id, id);
  if (position != null) run('UPDATE nodes SET position = ? WHERE id = ?', position, id);
  if (label !== undefined) run('UPDATE nodes SET label = ? WHERE id = ?', label, id);
  emit(n.book_id, 'outline', {}); return getNode(user, id);
}
export function reorder(user, bookId, order) { // [{id, parent_id}] na ordem final
  requireManage(user, bookId);
  tx(() => order.forEach((o, i) => run('UPDATE nodes SET position = ?, parent_id = ? WHERE id = ? AND book_id = ?', (i + 1) * 10, o.parent_id ?? null, o.id, bookId)));
  log(user.id, 'reorganizou capítulos', { bookId }); emit(bookId, 'outline', {});
}
export function deleteNode(user, id) {
  const n = nodeOr404(id); requireManage(user, n.book_id);
  run('UPDATE nodes SET parent_id = NULL WHERE parent_id = ?', id);
  run('DELETE FROM nodes WHERE id = ?', id);
  log(user.id, n.kind === 'part' ? 'apagou seção' : 'apagou capítulo', { bookId: n.book_id, detail: n.title }); emit(n.book_id, 'outline', {});
}
// Dados do capítulo (código, versão, datas, autores) em vários capítulos de uma vez.
export function bulkMeta(user, bookId, { nodeIds, set = {}, unset = [], addRevision = null }) {
  requireManage(user, bookId);
  const ids = nodeIds?.length ? nodeIds : all(`SELECT id FROM nodes WHERE book_id = ? AND kind = 'chapter'`, bookId).map((r) => r.id);
  let count = 0;
  for (const id of ids) {
    const n = one('SELECT * FROM nodes WHERE id = ? AND book_id = ?', id, bookId); if (!n) continue;
    const m = { ...json(n.meta), ...set }; for (const k of unset) delete m[k];
    if (addRevision && (addRevision.date || addRevision.by)) m.revisions = [...(Array.isArray(m.revisions) ? m.revisions : []), { date: addRevision.date || '', by: addRevision.by || '', note: addRevision.note || '' }];
    saveNode(user, id, { meta: m }); count++;
  }
  log(user.id, 'alterou dados de capítulos em lote', { bookId, detail: `${count} capítulo(s): ${Object.keys(set).concat(unset).concat(addRevision ? ['revisão'] : []).join(', ')}` });
  return { updated: count };
}

// ---------- versões
export function listVersions(user, nodeId) {
  const n = nodeOr404(nodeId); requireView(user, n.book_id);
  return all(`SELECT v.id, v.rev, v.title, v.kind, v.label, v.word_count, v.created_at, v.updated_at, v.author_id, u.name AS author FROM versions v LEFT JOIN users u ON u.id = v.author_id WHERE v.node_id = ? ORDER BY v.id DESC`, nodeId);
}
export function getVersion(user, id) {
  const v = one('SELECT v.*, u.name AS author FROM versions v LEFT JOIN users u ON u.id = v.author_id WHERE v.id = ?', id); if (!v) notFound('Versão não encontrada.');
  const n = nodeOr404(v.node_id); requireView(user, n.book_id);
  return { ...v, meta: json(v.meta) };
}
export function deleteVersion(user, id) {
  const v = one('SELECT * FROM versions WHERE id = ?', id); if (!v) notFound();
  const n = nodeOr404(v.node_id); requireManage(user, n.book_id);
  run('DELETE FROM versions WHERE id = ?', id);
  log(user.id, 'apagou versão', { bookId: n.book_id, nodeId: n.id, detail: `${n.title} — rev ${v.rev}` });
}
export function restoreVersion(user, id, via = 'web') {
  const v = getVersion(user, id);
  return saveNode(user, v.node_id, { content: v.content, title: v.title, meta: v.meta, explicit: true, kind: 'restore', label: `Restaurada da versão de ${v.created_at} (${v.author || '—'})` }, via);
}

// ---------- notas
export function listNotes(user, nodeId) {
  const n = nodeOr404(nodeId); requireView(user, n.book_id);
  return all(`SELECT x.*, u.name AS author, u.color FROM notes x LEFT JOIN users u ON u.id = x.author_id WHERE x.node_id = ? ORDER BY x.resolved, x.id`, nodeId);
}
export function addNote(user, nodeId, { body, quote = null, parent_id = null }, via = 'web') {
  const n = nodeOr404(nodeId);
  if (!canEditNode(user, n)) deny('Você precisa de permissão de edição para deixar notas.');
  body = String(body || '').trim(); if (!body) throw new HttpError(400, 'Escreva a nota.');
  const r = run('INSERT INTO notes (node_id, parent_id, author_id, quote, body) VALUES (?,?,?,?,?)', nodeId, parent_id, user.id, quote ? String(quote).slice(0, 400) : null, body.slice(0, 5000));
  log(user.id, 'deixou nota', { bookId: n.book_id, nodeId, detail: n.title, via }); emit(n.book_id, 'notes', { nodeId });
  return one('SELECT * FROM notes WHERE id = ?', r.lastInsertRowid);
}
export function updateNote(user, id, { resolved, body }) {
  const x = one('SELECT * FROM notes WHERE id = ?', id); if (!x) notFound();
  const n = nodeOr404(x.node_id); const role = bookRole(user, n.book_id);
  if (x.author_id !== user.id && !manages(role) && !(resolved != null && canEditNode(user, n, role))) deny();
  if (resolved != null) run('UPDATE notes SET resolved = ? WHERE id = ?', resolved ? 1 : 0, id);
  if (body != null && x.author_id === user.id) run('UPDATE notes SET body = ? WHERE id = ?', String(body), id);
  emit(n.book_id, 'notes', { nodeId: n.id });
}
export function deleteNote(user, id) {
  const x = one('SELECT * FROM notes WHERE id = ?', id); if (!x) notFound();
  const n = nodeOr404(x.node_id); if (x.author_id !== user.id && !manages(bookRole(user, n.book_id))) deny();
  run('DELETE FROM notes WHERE id = ?', id); emit(n.book_id, 'notes', { nodeId: n.id });
}

// ---------- índice remissivo
export function listTerms(user, bookId) { requireView(user, bookId); return all('SELECT * FROM index_terms WHERE book_id = ? ORDER BY term COLLATE NOCASE', bookId).map((t) => ({ ...t, aliases: json(t.aliases, []) })); }
export function saveTerms(user, bookId, terms, replace = false) {
  requireManage(user, bookId);
  tx(() => {
    if (replace) run('DELETE FROM index_terms WHERE book_id = ?', bookId);
    for (const t of terms) {
      const term = String(t.term || '').trim(); if (!term) continue;
      run(`INSERT INTO index_terms (book_id, term, aliases, see, mode) VALUES (?,?,?,?,?) ON CONFLICT(book_id, term) DO UPDATE SET aliases = excluded.aliases, see = excluded.see, mode = excluded.mode`,
        bookId, term, JSON.stringify((t.aliases || []).map(String).filter(Boolean)), t.see || null, ['auto', 'manual', 'off'].includes(t.mode) ? t.mode : 'auto');
    }
  });
  log(user.id, 'atualizou o índice remissivo', { bookId, detail: `${terms.length} termo(s)` });
  return listTerms(user, bookId);
}
export function deleteTerm(user, bookId, id) { requireManage(user, bookId); run('DELETE FROM index_terms WHERE id = ? AND book_id = ?', id, bookId); }

// ---------- busca
export function search(user, bookId, q, limit = 50) {
  requireView(user, bookId);
  q = String(q || '').trim(); if (q.length < 2) return [];
  const norm = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const nq = norm(q); const out = [];
  for (const n of all('SELECT id, title, kind, content FROM nodes WHERE book_id = ? ORDER BY position', bookId)) {
    const text = stripTags(n.content).replace(/\s+/g, ' '); const nt = norm(text); let i = nt.indexOf(nq), hits = 0;
    while (i >= 0 && out.length < limit) { hits++; if (hits <= 3) out.push({ nodeId: n.id, title: n.title, excerpt: '…' + text.slice(Math.max(0, i - 70), i + q.length + 70) + '…' }); i = nt.indexOf(nq, i + nq.length); }
    if (norm(n.title).includes(nq) && !hits) out.push({ nodeId: n.id, title: n.title, excerpt: '(título)' });
  }
  return out;
}

// ---------- importação (.docx já convertido no navegador)
export function importItems(user, bookId, items, fileName) {
  requireManage(user, bookId);
  let pos = (one('SELECT MAX(position) m FROM nodes WHERE book_id = ?', bookId).m || 0);
  let part = null, created = 0;
  tx(() => {
    for (const it of items) {
      pos += 10;
      const html = clean(it.html || ''); const title = String(it.title || 'Sem título').slice(0, 300);
      const meta = it.meta || {};
      const r = run(`INSERT INTO nodes (book_id, parent_id, kind, label, title, position, content, meta, headings, word_count, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        bookId, it.kind === 'part' ? null : part, it.kind === 'part' ? 'part' : 'chapter', it.label || null, title, pos, html, JSON.stringify(meta), JSON.stringify(headingsOf(html)), wordCount(html), user.id);
      const id = Number(r.lastInsertRowid);
      if (it.kind === 'part') part = id;
      for (const m of html.matchAll(/\/assets\/([\w.]+)/g)) run('UPDATE assets SET book_id = ? WHERE key = ? AND book_id IS NULL', bookId, m[1]);
      run(`INSERT INTO versions (node_id, rev, title, content, meta, author_id, kind, label, word_count) VALUES (?,?,?,?,?,?,?,?,?)`, id, 1, title, html, JSON.stringify(meta), user.id, 'import', `Importado de ${fileName || 'arquivo Word'}`, wordCount(html));
      created++;
    }
  });
  log(user.id, 'importou do Word', { bookId, detail: `${fileName || ''} (${created} itens)` });
  touchBook(bookId); emit(bookId, 'outline', {});
  return { created };
}

// ---------- registro
export function activity(user, { bookId = null, userId = null, limit = 200, before = null } = {}) {
  if (bookId) requireManage(user, bookId); else if (!user.is_admin) deny();
  const w = []; const p = [];
  if (bookId) { w.push('a.book_id = ?'); p.push(bookId); }
  if (userId) { w.push('a.user_id = ?'); p.push(userId); }
  if (before) { w.push('a.id < ?'); p.push(before); }
  return all(`SELECT a.*, u.name AS user_name, b.title AS book_title, n.title AS node_title FROM activity a LEFT JOIN users u ON u.id = a.user_id LEFT JOIN books b ON b.id = a.book_id LEFT JOIN nodes n ON n.id = a.node_id ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY a.id DESC LIMIT ?`, ...p, Math.min(limit, 1000));
}

// Alterações feitas por uma pessoa (versões de capítulos), nos livros que quem pergunta organiza.
export function userChanges(actor, userId, { limit = 100, before = null } = {}) {
  const books = actor.is_admin ? null : all('SELECT id FROM books WHERE owner_id = ?', actor.id).map((b) => b.id);
  if (!actor.is_admin && actor.id !== userId && !books.length) deny();
  const w = ['v.author_id = ?']; const p = [userId];
  if (books && actor.id !== userId) { w.push(`n.book_id IN (${books.map(() => '?').join(',') || 'NULL'})`); p.push(...books); }
  if (before) { w.push('v.id < ?'); p.push(before); }
  const rows = all(`SELECT v.id, v.node_id, v.rev, v.kind, v.label, v.word_count, v.created_at, v.updated_at, n.title AS chapter, n.book_id, b.title AS book,
      (SELECT pv.word_count FROM versions pv WHERE pv.node_id = v.node_id AND pv.id < v.id ORDER BY pv.id DESC LIMIT 1) AS prev_words
    FROM versions v JOIN nodes n ON n.id = v.node_id JOIN books b ON b.id = n.book_id WHERE ${w.join(' AND ')} ORDER BY v.id DESC LIMIT ?`, ...p, Math.min(limit, 500));
  const notes = all(`SELECT x.id, x.node_id, x.body, x.created_at, n.title AS chapter, n.book_id, b.title AS book FROM notes x JOIN nodes n ON n.id = x.node_id JOIN books b ON b.id = n.book_id WHERE x.author_id = ?${books && actor.id !== userId ? ` AND n.book_id IN (${books.map(() => '?').join(',') || 'NULL'})` : ''} ORDER BY x.id DESC LIMIT 50`, userId, ...(books && actor.id !== userId ? books : []));
  return { versions: rows.map((r) => ({ ...r, delta: r.prev_words == null ? null : r.word_count - r.prev_words })), notes };
}

// Livro inteiro para a prévia/exportação.
// Só o organizador (ou administrador) gera a prévia completa e baixa o livro.
export function fullBook(user, bookId) {
  requireManage(user, bookId);
  const b = getBook(user, bookId);
  const contents = all('SELECT id, content FROM nodes WHERE book_id = ?', bookId);
  const map = Object.fromEntries(contents.map((c) => [c.id, c.content]));
  const authors = {}; for (const n of b.nodes) authors[n.id] = n.editors.map((uid) => one('SELECT name FROM users WHERE id = ?', uid)?.name).filter(Boolean);
  return { ...b, nodes: b.nodes.map((n) => ({ ...n, content: map[n.id] || '' })), terms: listTerms(user, bookId) };
}
