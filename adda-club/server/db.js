// SQLite storage (built into Node 22). Swap for Postgres in production.
const _emit = process.emitWarning;
process.emitWarning = (w, ...a) => { if (String(w).includes('SQLite')) return; return _emit.call(process, w, ...a); };
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'adda.db');
if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
const db = new DatabaseSync(file);
db.exec(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  wallet TEXT UNIQUE NOT NULL,
  username TEXT UNIQUE,
  avatar TEXT DEFAULT '😎',
  bio TEXT DEFAULT '',
  chips INTEGER NOT NULL DEFAULT 10000,
  token_balance REAL NOT NULL DEFAULT 0,
  is_holder INTEGER NOT NULL DEFAULT 0,
  last_bonus INTEGER NOT NULL DEFAULT 0,
  banned INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS seeds (
  user_id INTEGER PRIMARY KEY, server_seed TEXT NOT NULL, client_seed TEXT NOT NULL, nonce INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS plays (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, game TEXT NOT NULL,
  bet INTEGER NOT NULL, payout INTEGER NOT NULL, detail TEXT, server_seed_hash TEXT, client_seed TEXT, nonce INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, text TEXT NOT NULL DEFAULT '',
  image TEXT, kind TEXT NOT NULL DEFAULT 'post', created_at INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS likes (post_id INTEGER NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY (post_id, user_id));
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL, user_id INTEGER NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS follows (follower INTEGER NOT NULL, followee INTEGER NOT NULL, PRIMARY KEY (follower, followee));
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL, user_id INTEGER NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT, reporter INTEGER NOT NULL, target_type TEXT NOT NULL, target_id INTEGER NOT NULL,
  reason TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS tournaments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT NOT NULL, currency TEXT NOT NULL, entry_fee REAL NOT NULL,
  max_players INTEGER NOT NULL, seed TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
  play_window_ms INTEGER NOT NULL, starts_at INTEGER, ends_at INTEGER, fee_pct REAL NOT NULL,
  created_at INTEGER NOT NULL, settled_at INTEGER
);
CREATE TABLE IF NOT EXISTS entries (
  tournament_id INTEGER NOT NULL, user_id INTEGER NOT NULL, started_at INTEGER, submitted_at INTEGER,
  score INTEGER, rank INTEGER, prize REAL NOT NULL DEFAULT 0, PRIMARY KEY (tournament_id, user_id)
);
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, currency TEXT NOT NULL, amount REAL NOT NULL,
  reason TEXT NOT NULL, ref TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_room ON messages(room, id DESC);
CREATE INDEX IF NOT EXISTS idx_plays_user ON plays(user_id, id DESC);
`);

function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// Every balance change goes through here so the ledger always explains the balance.
function adjust(userId, currency, amount, reason, ref) {
  const col = currency === 'token' ? 'token_balance' : 'chips';
  const u = db.prepare(`SELECT ${col} AS bal FROM users WHERE id = ?`).get(userId);
  if (!u) throw new Error('no such user');
  if (u.bal + amount < -1e-9) { const e = new Error('Not enough ' + (currency === 'token' ? 'tokens' : 'chips')); e.status = 400; throw e; }
  db.prepare(`UPDATE users SET ${col} = ${col} + ? WHERE id = ?`).run(amount, userId);
  db.prepare('INSERT INTO ledger (user_id, currency, amount, reason, ref, created_at) VALUES (?,?,?,?,?,?)')
    .run(userId, currency, amount, reason, ref == null ? null : String(ref), Date.now());
  return u.bal + amount;
}

module.exports = { db, tx, adjust };
