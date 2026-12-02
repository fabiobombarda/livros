// Senhas (scrypt), sessões por cookie httpOnly e tokens de API para os conectores do Claude.
import crypto from 'node:crypto';
import { one, run } from './db.js';

const SESSION_DAYS = 30;
export const COOKIE = 'livros_sess';

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}
export function checkPassword(pw, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, s, k] = stored.split('$');
  const key = crypto.scryptSync(pw, Buffer.from(s, 'base64'), 64, { N: 16384, r: 8, p: 1 });
  const ref = Buffer.from(k, 'base64');
  return ref.length === key.length && crypto.timingSafeEqual(ref, key);
}
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

export function createSession(userId, ip) {
  const token = randomToken();
  run(`INSERT INTO sessions (token_hash, user_id, expires_at, ip) VALUES (?,?,datetime('now', ?),?)`, sha256(token), userId, `+${SESSION_DAYS} days`, ip || null);
  return token;
}
export function destroySession(token) { if (token) run('DELETE FROM sessions WHERE token_hash = ?', sha256(token)); }

function parseCookies(h) {
  const o = {}; if (!h) return o;
  for (const part of h.split(';')) { const i = part.indexOf('='); if (i > 0) o[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); }
  return o;
}
export function sessionUser(req) {
  const t = parseCookies(req.headers.cookie)[COOKIE];
  if (!t) return null;
  const u = one(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > datetime('now') AND u.active = 1`, sha256(t));
  return u || null;
}
export function sessionToken(req) { return parseCookies(req.headers.cookie)[COOKIE]; }

export function cookieHeader(token, secure) {
  const base = `${COOKIE}=${token ? encodeURIComponent(token) : ''}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
  return token ? `${base}; Max-Age=${SESSION_DAYS * 86400}` : `${base}; Max-Age=0`;
}

// Tokens dos conectores: "Authorization: Bearer lvr_..."
export function createApiToken(userId, name, scope) {
  const token = `lvr_${scope === 'maintenance' ? 'm' : 'b'}_${randomToken(30)}`;
  run('INSERT INTO api_tokens (user_id, name, scope, token_hash) VALUES (?,?,?,?)', userId, name, scope, sha256(token));
  return token;
}
export function tokenUser(req, scope) {
  // aceita "Authorization: Bearer <chave>", "x-api-key: <chave>" ou "x-auth-token: <chave>" (com ou sem "Bearer ")
  const raw = req.headers.authorization || req.headers['x-api-key'] || req.headers['x-auth-token'] || '';
  const tok = String(raw).trim().replace(/^Bearer\s+/i, '');
  if (!/^lvr_[bm]_\S+$/.test(tok)) return null;
  const row = one(`SELECT t.id AS token_id, t.scope, u.* FROM api_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ? AND t.revoked = 0 AND u.active = 1`, sha256(tok));
  if (!row || row.scope !== scope) return null;
  run(`UPDATE api_tokens SET last_used = datetime('now') WHERE id = ?`, row.token_id);
  return row;
}

// Limite simples de tentativas de login por IP+e-mail.
const attempts = new Map();
export function loginAllowed(key) {
  const now = Date.now(); const a = (attempts.get(key) || []).filter((t) => now - t < 15 * 60 * 1000);
  attempts.set(key, a); return a.length < 8;
}
export function loginFailed(key) { const a = attempts.get(key) || []; a.push(Date.now()); attempts.set(key, a); }
export function loginOk(key) { attempts.delete(key); }
