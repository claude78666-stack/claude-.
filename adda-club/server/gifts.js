// Gifts: players send each other tokens from their in-app balance. The platform keeps GIFT_FEE_PCT
// (5%) of every gift as a transaction fee, shown before sending; the rest goes to the receiver.
const { db, tx, adjust } = require('./db');
const config = require('./config');

db.exec(`CREATE TABLE IF NOT EXISTS gifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, from_id INTEGER NOT NULL, to_id INTEGER NOT NULL, item TEXT, amount REAL NOT NULL,
  fee REAL NOT NULL, note TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gifts_from ON gifts(from_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_gifts_to ON gifts(to_id, id DESC);`);

const C = config.gifts;
const err = (m, status = 400) => Object.assign(new Error(m), { status });
const round6 = (n) => Math.round(n * 1e6) / 1e6;
const CATALOG = [
  { id: 'rose', emoji: '🌹', name: 'Rose', amount: 10 }, { id: 'coffee', emoji: '☕', name: 'Coffee', amount: 50 },
  { id: 'teddy', emoji: '🧸', name: 'Teddy', amount: 100 }, { id: 'bouquet', emoji: '💐', name: 'Bouquet', amount: 250 },
  { id: 'diamond', emoji: '💎', name: 'Diamond', amount: 500 }, { id: 'rocket', emoji: '🚀', name: 'Rocket', amount: 1000 },
  { id: 'trophy', emoji: '🏆', name: 'Trophy', amount: 2500 }, { id: 'crown', emoji: '👑', name: 'Crown', amount: 5000 },
];
const quote = (amount) => { const fee = round6((amount * C.feePct) / 100); return { amount, fee, feePct: C.feePct, receives: round6(amount - fee) }; };
const sentToday = (userId) => db.prepare('SELECT COALESCE(SUM(amount),0) AS s FROM gifts WHERE from_id=? AND created_at > ?').get(userId, Date.now() - 864e5).s;

function options(user) {
  return { catalog: CATALOG.map((g) => ({ ...g, ...quote(g.amount) })), feePct: C.feePct, min: C.min, dailyMax: C.dailyMax, sentToday: sentToday(user.id),
    balance: db.prepare('SELECT token_balance AS b FROM users WHERE id=?').get(user.id).b, symbol: config.tokenSymbol };
}

function send(user, body = {}, { blocked } = {}) {
  const toId = Number(body.to);
  const item = body.gift ? CATALOG.find((g) => g.id === body.gift) : null;
  if (body.gift && !item) throw err('Pick a gift');
  const amount = item ? item.amount : Math.round(Number(body.amount) * 1e6) / 1e6;
  if (!(amount >= C.min)) throw err(`The smallest gift is ${C.min} $${config.tokenSymbol}`);
  if (toId === user.id) throw err("You can't send a gift to yourself");
  const text = String(body.note || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 120);
  return tx(() => {
    const from = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
    const to = db.prepare('SELECT * FROM users WHERE id=?').get(toId);
    if (!to || to.banned) throw err('That player was not found', 404);
    if (blocked && blocked(user.id, toId)) throw err("You can't send gifts to this player", 403);
    if (amount > from.token_balance + 1e-9) throw err(`You need ${amount.toLocaleString('en-US')} $${config.tokenSymbol} for this gift. You have ${from.token_balance.toLocaleString('en-US')}`);
    if (sentToday(user.id) + amount > C.dailyMax) throw err(`You can send up to ${C.dailyMax.toLocaleString('en-US')} $${config.tokenSymbol} in gifts a day`, 429);
    const q = quote(amount), now = Date.now();
    const id = Number(db.prepare('INSERT INTO gifts (from_id, to_id, item, amount, fee, note, created_at) VALUES (?,?,?,?,?,?,?)').run(user.id, toId, item ? item.id : null, amount, q.fee, text || null, now).lastInsertRowid);
    adjust(user.id, 'token', -amount, 'gift_sent', id);
    adjust(toId, 'token', q.receives, 'gift_received', id);
    if (q.fee > 0) db.prepare("INSERT INTO ledger (user_id, currency, amount, reason, ref, created_at) VALUES (NULL,'token',?,?,?,?)").run(q.fee, 'gift_fee', String(id), now);
    return { id, to: toId, toName: to.username, item: item ? { id: item.id, emoji: item.emoji, name: item.name } : null, ...q, note: text || null, balance: round6(from.token_balance - amount) };
  });
}

// Gifts in and out, for the wallet history.
function history(userId) {
  return db.prepare(`SELECT g.*, f.username AS from_name, t.username AS to_name FROM gifts g JOIN users f ON f.id=g.from_id JOIN users t ON t.id=g.to_id
    WHERE g.from_id=? OR g.to_id=? ORDER BY g.id DESC LIMIT 30`).all(userId, userId).map((g) => {
    const out = g.from_id === userId, it = CATALOG.find((c) => c.id === g.item);
    return { type: out ? 'gift_sent' : 'gift_received', id: g.id, amount: out ? g.amount : round6(g.amount - g.fee), status: 'sent', at: g.created_at,
      who: out ? g.to_name : g.from_name, whoId: out ? g.to_id : g.from_id, emoji: it ? it.emoji : '🎁', note: g.note };
  });
}

module.exports = { CATALOG, quote, options, send, history };
