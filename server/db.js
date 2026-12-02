// Banco de dados SQLite (embutido no Node 22, sem dependências nativas).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'assets'), { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'backups'), { recursive: true });

export const DB_PATH = path.join(DATA_DIR, 'livros.db');
// Restauração de backup pedida pela manutenção: aplicada antes de abrir o banco.
const pending = path.join(DATA_DIR, 'restore-pending');
if (fs.existsSync(pending)) {
  const src = path.join(DATA_DIR, 'backups', fs.readFileSync(pending, 'utf8').trim() + '.db');
  if (fs.existsSync(src)) { for (const x of ['', '-wal', '-shm']) { try { fs.unlinkSync(DB_PATH + x); } catch {} } fs.copyFileSync(src, DB_PATH); console.log('[livros] backup restaurado:', src); }
  fs.unlinkSync(pending);
}
export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass_hash TEXT,
  is_admin INTEGER NOT NULL DEFAULT 0,
  is_bot INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  color TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  ip TEXT
);
CREATE TABLE IF NOT EXISTS api_tokens (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('books','maintenance')),
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_used TEXT,
  revoked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS books (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  subtitle TEXT,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  settings TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS book_members (
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('viewer','editor_some','editor_all')),
  PRIMARY KEY (book_id, user_id)
);
CREATE TABLE IF NOT EXISTS nodes (
  id INTEGER PRIMARY KEY,
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  parent_id INTEGER REFERENCES nodes(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('part','chapter')),
  label TEXT,
  title TEXT NOT NULL,
  position REAL NOT NULL DEFAULT 0,
  content TEXT NOT NULL DEFAULT '',
  meta TEXT NOT NULL DEFAULT '{}',
  headings TEXT NOT NULL DEFAULT '[]',
  word_count INTEGER NOT NULL DEFAULT 0,
  rev INTEGER NOT NULL DEFAULT 1,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS nodes_book ON nodes(book_id, position);
CREATE TABLE IF NOT EXISTS chapter_editors (
  node_id INTEGER NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (node_id, user_id)
);
CREATE TABLE IF NOT EXISTS versions (
  id INTEGER PRIMARY KEY,
  node_id INTEGER NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  rev INTEGER NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  meta TEXT NOT NULL DEFAULT '{}',
  author_id INTEGER REFERENCES users(id),
  kind TEXT NOT NULL DEFAULT 'auto',
  label TEXT,
  word_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS versions_node ON versions(node_id, id);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY,
  node_id INTEGER NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
  parent_id INTEGER REFERENCES notes(id) ON DELETE CASCADE,
  author_id INTEGER REFERENCES users(id),
  quote TEXT,
  body TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS index_terms (
  id INTEGER PRIMARY KEY,
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  term TEXT NOT NULL,
  aliases TEXT NOT NULL DEFAULT '[]',
  see TEXT,
  mode TEXT NOT NULL DEFAULT 'auto' CHECK (mode IN ('auto','manual','off')),
  UNIQUE(book_id, term)
);
CREATE TABLE IF NOT EXISTS assets (
  id INTEGER PRIMARY KEY,
  book_id INTEGER REFERENCES books(id) ON DELETE SET NULL,
  key TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  book_id INTEGER,
  node_id INTEGER,
  action TEXT NOT NULL,
  detail TEXT,
  ip TEXT,
  via TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS activity_time ON activity(id DESC);
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);
`);

// migrações simples (colunas novas em bancos já existentes)
const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
if (!cols('users').includes('title')) db.exec(`ALTER TABLE users ADD COLUMN title TEXT`);
if (!cols('users').includes('specialty')) db.exec(`ALTER TABLE users ADD COLUMN specialty TEXT`);
if (!cols('book_members').includes('func')) db.exec(`ALTER TABLE book_members ADD COLUMN func TEXT`);
if (!cols('books').includes('owner_func')) db.exec(`ALTER TABLE books ADD COLUMN owner_func TEXT`);

export const one = (sql, ...p) => db.prepare(sql).get(...p);
export const all = (sql, ...p) => db.prepare(sql).all(...p);
export const run = (sql, ...p) => db.prepare(sql).run(...p);
export function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}
export const json = (s, d = {}) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

export function log(userId, action, { bookId = null, nodeId = null, detail = null, ip = null, via = 'web' } = {}) {
  run('INSERT INTO activity (user_id, book_id, node_id, action, detail, ip, via) VALUES (?,?,?,?,?,?,?)',
    userId ?? null, bookId, nodeId, action, detail ? String(detail).slice(0, 500) : null, ip, via);
}
