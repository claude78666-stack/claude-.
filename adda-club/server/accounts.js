// Email accounts: sign up with email, password, phone and a username; a wallet is optional and can be linked later.
//
//  - One account per email, one per phone number, one username per account. The username is chosen at
//    sign-up and can never be changed.
//  - Passwords are stored only as a salted scrypt hash.
//  - Wrong-password guesses are limited per email and per IP.
//  - An account without a wallet gets a placeholder in users.wallet ("MAIL…"), so everything that
//    needs a real wallet (deposits, withdrawals, on-chain prizes) can tell it apart.
const crypto = require('crypto');
const { db, tx } = require('./db');
const config = require('./config');

for (const sql of ['ALTER TABLE users ADD COLUMN email TEXT', 'ALTER TABLE users ADD COLUMN pass_hash TEXT', 'ALTER TABLE users ADD COLUMN phone TEXT']) {
  try { db.exec(sql); } catch { /* already there */ }
}
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone IS NOT NULL;`);

const bad = (m, status = 400) => Object.assign(new Error(m), { status });
const RESERVED_NAMES = /^(admin|administrator|mod|moderator|support|help|official|team|staff|system|root|playmate|mate|treasury|dev|developer|owner|null|undefined|me|you)$/i;
// A real Solana wallet, as opposed to a demo or email-account placeholder.
const hasWallet = (u) => !!u && !/^(DEMO|MAIL)/.test(String(u.wallet || ''));

// Hashing runs off the main thread (async scrypt), so logins don't pause the server for everyone else.
const scrypt = (pw, salt) => new Promise((res, rej) => crypto.scrypt(String(pw), salt, 64, (e, k) => (e ? rej(e) : res(k))));
async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${(await scrypt(pw, salt)).toString('hex')}`;
}
async function checkPassword(pw, stored) {
  const [kind, salt, hash] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const a = await scrypt(pw, Buffer.from(salt, 'hex')), b = Buffer.from(hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// So an unknown email takes as long to check as a known one.
const DUMMY = (() => { const salt = crypto.randomBytes(16); return `scrypt$${salt.toString('hex')}$${crypto.scryptSync('x', salt, 64).toString('hex')}`; })();

const cleanEmail = (e) => String(e || '').trim().toLowerCase();
function cleanPhone(p) {
  const s = String(p || '').replace(/[\s().-]/g, '');
  return /^\+?\d{7,15}$/.test(s) ? (s.startsWith('+') ? s : '+' + s) : null;
}

// Failed logins and sign-ups, per key (email or IP), in a sliding window.
const tries = new Map();
function limited(key, max, windowMs) {
  const now = Date.now(), t = (tries.get(key) || []).filter((x) => now - x < windowMs);
  tries.set(key, t);
  return t.length >= max;
}
const note = (key) => tries.set(key, [...(tries.get(key) || []), Date.now()]);
setInterval(() => { const now = Date.now(); for (const [k, t] of tries) if (!t.some((x) => now - x < 3600e3)) tries.delete(k); }, 600e3).unref();

async function signup(body = {}, { ip } = {}) {
  const email = cleanEmail(body.email), phone = cleanPhone(body.phone), username = String(body.username || '').trim(), password = String(body.password || '');
  if (!/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) throw bad('Enter a valid email address');
  if (password.length < 8 || password.length > 200) throw bad('Password: at least 8 characters');
  if (!phone) throw bad('Enter your phone number with country code, e.g. +1 555 123 4567');
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) throw bad('Username: 3–20 letters, numbers or _');
  if (RESERVED_NAMES.test(username)) throw bad('That username is reserved');
  if (body.adult !== true) throw bad('You must be 18 or older to join');
  if (ip && limited('signup:' + ip, 5, 3600e3)) throw bad('Too many new accounts from your network. Try again later', 429);
  const pass = await hashPassword(password);
  const id = tx(() => {
    if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) throw bad('That email already has an account. Log in instead');
    if (db.prepare('SELECT 1 FROM users WHERE phone=?').get(phone)) throw bad('That phone number already has an account');
    if (db.prepare('SELECT 1 FROM usernames WHERE name_lower=?').get(username.toLowerCase())) throw bad('That username is taken');
    const now = Date.now();
    const uid = Number(db.prepare('INSERT INTO users (wallet, username, chips, created_at, email, pass_hash, phone) VALUES (?,?,?,?,?,?,?)')
      .run('MAIL' + crypto.randomBytes(12).toString('hex'), username, config.startChips, now, email, pass, phone).lastInsertRowid);
    db.prepare('INSERT INTO usernames (name_lower, user_id, created_at) VALUES (?,?,?)').run(username.toLowerCase(), uid, now);
    db.prepare('INSERT INTO ledger (user_id, currency, amount, reason, created_at) VALUES (?,?,?,?,?)').run(uid, 'chips', config.startChips, 'welcome', now);
    return uid;
  });
  if (ip) note('signup:' + ip);
  return db.prepare('SELECT * FROM users WHERE id=?').get(id);
}

// Wrong guesses are counted per email *from your network*, so a stranger can't lock someone else out
// by typing wrong passwords for their email. A much higher per-email cap still stops spread-out guessing.
async function login(body = {}, { ip } = {}) {
  const email = cleanEmail(body.email).slice(0, 200);
  if (limited(`login:${email}:${ip}`, 8, 15 * 60e3) || limited('loginall:' + email, 50, 15 * 60e3) || (ip && limited('loginip:' + ip, 40, 15 * 60e3))) throw bad('Too many tries. Wait 15 minutes and try again', 429);
  const u = email ? db.prepare('SELECT * FROM users WHERE email=?').get(email) : null;
  const ok = (await checkPassword(String(body.password || '').slice(0, 200), u ? u.pass_hash : DUMMY)) && !!u;
  if (!ok) { note(`login:${email}:${ip}`); note('loginall:' + email); if (ip) note('loginip:' + ip); throw bad('Wrong email or password', 401); }
  if (u.banned) throw bad('This account is banned', 403);
  return u;
}

// Adds a real wallet (already proven by a signed message) to an email account.
function linkWallet(user, wallet) {
  return tx(() => {
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
    if (hasWallet(u)) throw bad('This account already has a wallet linked');
    if (String(u.wallet).startsWith('DEMO')) throw bad('Demo accounts can\'t link a wallet');
    if (db.prepare('SELECT 1 FROM users WHERE wallet=?').get(wallet)) throw bad('That wallet already has its own account. Log in with it instead', 409);
    db.prepare('UPDATE users SET wallet=? WHERE id=?').run(wallet, u.id);
    return db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
  });
}

// Changing the password logs out every other device (keepSession is the hash of this device's session).
async function changePassword(user, body = {}, keepSession) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
  if (!u.pass_hash) throw bad('This account logs in with a wallet');
  if (limited('pw:' + u.id, 8, 15 * 60e3)) throw bad('Too many tries. Wait 15 minutes and try again', 429);
  if (!(await checkPassword(String(body.current || '').slice(0, 200), u.pass_hash))) { note('pw:' + u.id); throw bad('Your current password is wrong', 401); }
  const next = String(body.next || '');
  if (next.length < 8 || next.length > 200) throw bad('Password: at least 8 characters');
  db.prepare('UPDATE users SET pass_hash=? WHERE id=?').run(await hashPassword(next), u.id);
  db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(u.id, String(keepSession || ''));
  return { ok: true };
}

const maskEmail = (e) => (e ? e.replace(/^(.).*(@.*)$/, '$1•••$2') : null);
const maskPhone = (p) => (p ? p.slice(0, 3) + '•••' + p.slice(-2) : null);

module.exports = { signup, login, linkWallet, changePassword, hasWallet, hashPassword, checkPassword, cleanPhone, maskEmail, maskPhone, RESERVED_NAMES };
