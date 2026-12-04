// SQLite storage (built into Node 22). Swap for Postgres in production.
const _emit = process.emitWarning;
process.emitWarning = (w, ...a) => { if (String(w).includes('SQLite')) return; return _emit.call(process, w, ...a); };
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'playmate.db');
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
CREATE TABLE IF NOT EXISTS payouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, wallet TEXT NOT NULL, amount REAL NOT NULL,
  reason TEXT NOT NULL, ref TEXT, status TEXT NOT NULL, tx_sig TEXT, error TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_room ON messages(room, id DESC);
CREATE INDEX IF NOT EXISTS idx_plays_user ON plays(user_id, id DESC);
`);

// Columns added after the first release (ignored if they already exist).
for (const sql of [
  "ALTER TABLE tournaments ADD COLUMN kind TEXT NOT NULL DEFAULT 'skill'",
  'ALTER TABLE tournaments ADD COLUMN prize_amount REAL NOT NULL DEFAULT 0',
  "ALTER TABLE tournaments ADD COLUMN prize_currency TEXT NOT NULL DEFAULT 'chips'",
  'ALTER TABLE tournaments ADD COLUMN start_stack INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE tournaments ADD COLUMN rounds INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE tournaments ADD COLUMN min_bet INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE tournaments ADD COLUMN max_bet INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE entries ADD COLUMN stack INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE entries ADD COLUMN rounds_left INTEGER NOT NULL DEFAULT 0',
]) { try { db.exec(sql); } catch { /* already there */ } }

// Usernames are permanent: one per wallet, chosen once, never changed and never given to anyone else
// (case-insensitive). The registry keeps a name even if the account is banned or removed.
db.exec(`CREATE TABLE IF NOT EXISTS usernames (name_lower TEXT PRIMARY KEY, user_id INTEGER NOT NULL UNIQUE, created_at INTEGER NOT NULL)`);
db.exec(`INSERT OR IGNORE INTO usernames (name_lower, user_id, created_at)
  SELECT lower(username), id, created_at FROM users WHERE username IS NOT NULL ORDER BY id`);

function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// Every balance change goes through here so the ledger always explains the balance.
// currency: 'chips' (free), 'token' (internal token ledger) or 't:<id>' (a tournament stack).
function balanceOf(userId, currency) {
  if (String(currency).startsWith('t:')) {
    const e = db.prepare('SELECT stack FROM entries WHERE tournament_id=? AND user_id=?').get(Number(currency.slice(2)), userId);
    return e ? e.stack : 0;
  }
  const col = currency === 'token' ? 'token_balance' : 'chips';
  return db.prepare(`SELECT ${col} AS bal FROM users WHERE id = ?`).get(userId).bal;
}
function adjust(userId, currency, amount, reason, ref) {
  const bal = balanceOf(userId, currency);
  if (bal + amount < -1e-9) {
    const e = new Error(String(currency).startsWith('t:') ? 'Not enough tournament chips' : 'Not enough ' + (currency === 'token' ? 'tokens' : 'chips'));
    e.status = 400; throw e;
  }
  if (String(currency).startsWith('t:')) {
    db.prepare('UPDATE entries SET stack = stack + ? WHERE tournament_id=? AND user_id=?').run(amount, Number(currency.slice(2)), userId);
    return bal + amount; // tournament stacks are play money inside one event; not written to the ledger
  }
  const col = currency === 'token' ? 'token_balance' : 'chips';
  db.prepare(`UPDATE users SET ${col} = ${col} + ? WHERE id = ?`).run(amount, userId);
  db.prepare('INSERT INTO ledger (user_id, currency, amount, reason, ref, created_at) VALUES (?,?,?,?,?,?)')
    .run(userId, currency, amount, reason, ref == null ? null : String(ref), Date.now());
  return bal + amount;
}

module.exports = { db, tx, adjust, balanceOf };
