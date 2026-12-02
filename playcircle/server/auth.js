'use strict';
const crypto = require('node:crypto');

const SESSION_COOKIE = 'pc_session';
const SESSION_DAYS = 30;
const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;
const AVATAR_COLORS = ['#2F6FDE', '#7B3FD1', '#C2410C', '#B4235A', '#0B7285', '#4D7C0F', '#8A5A00', '#2B7A3E'];

// scrypt with a per-user random salt. Stored as "scrypt$<salt hex>$<hash hex>".
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(password, stored) {
  const [scheme, saltHex, hashHex] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(expected, actual);
}

function validateSignup(username, password) {
  if (typeof username !== 'string' || !USERNAME_RE.test(username)) {
    return 'Username must be 3–20 letters, numbers or underscores.';
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) {
    return 'Password must be at least 8 characters.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must contain at least one letter and one number.';
  }
  return null;
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}

function createAuth(db) {
  const q = {
    insertUser: db.prepare('INSERT INTO users (username, pass_hash, display_name, avatar_color, created_at) VALUES (?, ?, ?, ?, ?)'),
    userByName: db.prepare('SELECT * FROM users WHERE username = ?'),
    insertSession: db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)'),
    sessionUser: db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.created_at > ?'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
    ledger: db.prepare('INSERT INTO coin_ledger (user_id, delta, reason, created_at) VALUES (?, ?, ?, ?)')
  };

  // Simple in-memory login throttle: 10 failures per 15 minutes per key.
  const failures = new Map();
  function throttled(key) {
    const now = Date.now();
    const rec = failures.get(key);
    if (!rec || now - rec.first > 15 * 60 * 1000) return false;
    return rec.count >= 10;
  }
  function recordFailure(key) {
    const now = Date.now();
    const rec = failures.get(key);
    if (!rec || now - rec.first > 15 * 60 * 1000) failures.set(key, { first: now, count: 1 });
    else rec.count += 1;
  }

  function signup(username, password) {
    const err = validateSignup(username, password);
    if (err) return { error: err };
    if (q.userByName.get(username)) return { error: 'That username is taken.' };
    const color = AVATAR_COLORS[crypto.randomInt(AVATAR_COLORS.length)];
    const now = Date.now();
    const info = q.insertUser.run(username, hashPassword(password), username, color, now);
    const userId = Number(info.lastInsertRowid);
    q.ledger.run(userId, 10000, 'starting coins', now);
    return { userId };
  }

  function login(username, password, ip) {
    const key = `${ip}|${String(username).toLowerCase()}`;
    if (throttled(key)) return { error: 'Too many attempts. Try again in 15 minutes.' };
    const user = typeof username === 'string' ? q.userByName.get(username) : null;
    if (!user || typeof password !== 'string' || !verifyPassword(password, user.pass_hash)) {
      recordFailure(key);
      return { error: 'Wrong username or password.' };
    }
    failures.delete(key);
    return { userId: user.id };
  }

  function createSession(userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    q.insertSession.run(token, userId, Date.now());
    return token;
  }

  function userFromToken(token) {
    if (!token) return null;
    const cutoff = Date.now() - SESSION_DAYS * 24 * 3600 * 1000;
    return q.sessionUser.get(token, cutoff) || null;
  }

  function destroySession(token) {
    if (token) q.deleteSession.run(token);
  }

  function cookieHeader(token, secure) {
    const parts = [`${SESSION_COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${SESSION_DAYS * 24 * 3600}`];
    if (secure) parts.push('Secure');
    return parts.join('; ');
  }

  function clearCookieHeader() {
    return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
  }

  function tokenFromCookieHeader(header) {
    return parseCookies(header)[SESSION_COOKIE] || null;
  }

  return { signup, login, createSession, userFromToken, destroySession, cookieHeader, clearCookieHeader, tokenFromCookieHeader };
}

module.exports = { createAuth, hashPassword, verifyPassword, validateSignup, parseCookies };
