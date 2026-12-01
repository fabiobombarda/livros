// Tempo real por livro (Server-Sent Events): presença e avisos de alteração.
const subs = new Map(); // bookId -> Set<{res, user, nodeId, id}>
let seq = 0;

export function subscribe(bookId, user, res) {
  const s = { res, user: { id: user.id, name: user.name, color: user.color, is_bot: !!user.is_bot }, nodeId: null, editing: false, id: ++seq, at: Date.now() };
  if (!subs.has(bookId)) subs.set(bookId, new Set());
  subs.get(bookId).add(s);
  broadcastPresence(bookId);
  return s;
}
export function unsubscribe(bookId, s) { subs.get(bookId)?.delete(s); broadcastPresence(bookId); }
export function setFocus(bookId, userId, nodeId, editing) {
  for (const s of subs.get(bookId) || []) if (s.user.id === userId) { s.nodeId = nodeId; s.editing = !!editing; s.at = Date.now(); }
  broadcastPresence(bookId);
}
export function presence(bookId) {
  const m = new Map();
  for (const s of subs.get(bookId) || []) { const p = m.get(s.user.id); if (!p || s.at > p.at) m.set(s.user.id, { ...s.user, nodeId: s.nodeId, editing: s.editing, at: s.at }); }
  return [...m.values()];
}
export function emit(bookId, type, data) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const s of subs.get(bookId) || []) { try { s.res.write(msg); } catch {} }
}
function broadcastPresence(bookId) { emit(bookId, 'presence', presence(bookId)); }
setInterval(() => { for (const set of subs.values()) for (const s of set) { try { s.res.write(': ping\n\n'); } catch {} } }, 25000).unref();
