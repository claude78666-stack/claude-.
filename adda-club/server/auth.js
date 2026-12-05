// Wallet login: the server sends a one-time message, the wallet signs it,
// the server checks the signature. No passwords, no private keys ever leave the wallet.
const crypto = require('crypto');
const nacl = require('tweetnacl');
const bs58 = require('bs58').default || require('bs58');
const { db } = require('./db');
const config = require('./config');

const nonces = new Map(); // nonce -> { wallet, message, exp }
const bad = (m, status = 400) => Object.assign(new Error(m), { status });

// The site's real address. In production this comes from PUBLIC_URL, never from the request,
// so a look-alike site can't get a valid login message for its own domain.
function siteOrigin(reqHost, proto = 'https') {
  if (config.publicUrl) return new URL(config.publicUrl);
  return new URL(`${proto}://${reqHost || 'localhost'}`);
}
function checkHost(reqHost) {
  if (config.publicUrl && reqHost && reqHost !== new URL(config.publicUrl).host) throw bad('Please log in on ' + new URL(config.publicUrl).host);
}

// Sign-In With Solana (SIWS) format. Phantom, Solflare and Backpack recognise it, show it as a sign-in,
// and warn the user if the website asking is not the domain written in the message.
function loginMessage({ domain, uri, wallet, nonce, issuedAt, expiresAt }) {
  return `${domain} wants you to sign in with your Solana account:\n${wallet}\n\n` +
    `Sign in to ${config.appName}. This only proves you own this wallet: it is not a transaction and costs nothing.\n\n` +
    `URI: ${uri}\nVersion: 1\nChain ID: mainnet\nNonce: ${nonce}\nIssued At: ${issuedAt}\nExpiration Time: ${expiresAt}`;
}

function validWallet(wallet) {
  try { return bs58.decode(String(wallet || '')).length === 32; } catch { return false; }
}

function newNonce(wallet, reqHost, proto) {
  if (!validWallet(wallet)) throw bad('Connect a Solana wallet first');
  checkHost(reqHost);
  const origin = siteOrigin(reqHost, proto);
  const nonce = crypto.randomBytes(16).toString('hex');
  const now = Date.now(), exp = now + 5 * 60 * 1000;
  const message = loginMessage({ domain: origin.host, uri: origin.origin, wallet, nonce, issuedAt: new Date(now).toISOString(), expiresAt: new Date(exp).toISOString() });
  for (const [k, v] of nonces) if (v.exp < now) nonces.delete(k);
  if (nonces.size > 50000) throw bad('Busy, try again in a minute', 503);
  nonces.set(nonce, { wallet, message, exp });
  return { nonce, message };
}

function verifyLogin({ wallet, signature, nonce }) {
  const n = nonces.get(String(nonce));
  if (!n || n.exp < Date.now()) throw bad('Login expired, try again');
  nonces.delete(String(nonce)); // single use, even if the signature is wrong
  if (n.wallet !== wallet) throw bad('Wallet changed, try again');
  let pub, sig;
  try { pub = bs58.decode(wallet); sig = Buffer.from(String(signature), 'base64'); } catch { throw bad('Bad signature'); }
  if (pub.length !== 32 || sig.length !== 64) throw bad('Bad signature');
  if (!nacl.sign.detached.verify(new TextEncoder().encode(n.message), new Uint8Array(sig), pub)) throw bad('Signature does not match wallet', 401);
  return wallet;
}

function userForWallet(wallet) {
  let u = db.prepare('SELECT * FROM users WHERE wallet = ?').get(wallet);
  if (!u) {
    db.prepare('INSERT INTO users (wallet, chips, created_at) VALUES (?,?,?)').run(wallet, config.startChips, Date.now());
    u = db.prepare('SELECT * FROM users WHERE wallet = ?').get(wallet);
    db.prepare('INSERT INTO ledger (user_id, currency, amount, reason, created_at) VALUES (?,?,?,?,?)').run(u.id, 'chips', config.startChips, 'welcome', Date.now());
  }
  return u;
}

// Only a SHA-256 of each session token is stored, so a leaked database can't be used to log in.
const tokenHash = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(tokenHash(token), userId, Date.now());
  db.prepare('DELETE FROM sessions WHERE created_at < ?').run(Date.now() - SESSION_TTL);
  return token;
}
function endSession(token) { db.prepare('DELETE FROM sessions WHERE token=?').run(tokenHash(token)); }

const SESSION_TTL = 30 * 24 * 3600 * 1000;
function userFromToken(token) {
  if (!token) return null;
  const s = db.prepare('SELECT * FROM sessions WHERE token = ?').get(tokenHash(token));
  if (!s || s.created_at + SESSION_TTL < Date.now()) return null;
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(s.user_id);
  if (!u || u.banned) return null;
  return u;
}

function requireUser(req, res, next) {
  const h = req.headers.authorization || '';
  const u = userFromToken(h.startsWith('Bearer ') ? h.slice(7) : null);
  if (!u) return res.status(401).json({ error: 'Please log in' });
  req.user = u;
  next();
}

function isAdmin(u) { return !!u && config.admins.includes(String(u.wallet)); } // exact match: base58 is case-sensitive

// Holder badge: read the wallet's balance of TOKEN_MINT from a Solana RPC.
const holderChecked = new Map(); // userId -> last RPC check (keeps RPC costs down)
setInterval(() => { const now = Date.now(); for (const [k, t] of holderChecked) if (now - t > 10 * 60e3) holderChecked.delete(k); }, 600e3).unref(); // forget old entries
async function refreshHolder(user, { force = false } = {}) {
  if (!config.tokenMint || !config.solanaRpc || /^(DEMO|MAIL)/.test(user.wallet)) return user.is_holder;
  if (!force && Date.now() - (holderChecked.get(user.id) || 0) < 10 * 60 * 1000) return user.is_holder;
  holderChecked.set(user.id, Date.now());
  try {
    const r = await fetch(config.solanaRpc, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner',
        params: [user.wallet, { mint: config.tokenMint }, { encoding: 'jsonParsed' }] }),
      signal: AbortSignal.timeout(5000),
    });
    const j = await r.json();
    const amt = (j.result?.value || []).reduce((s, a) => s + (a.account.data.parsed.info.tokenAmount.uiAmount || 0), 0);
    const holder = amt >= config.holderMin ? 1 : 0;
    db.prepare('UPDATE users SET is_holder = ? WHERE id = ?').run(holder, user.id);
    return holder;
  } catch { return user.is_holder; }
}

module.exports = { loginMessage, newNonce, verifyLogin, userForWallet, createSession, endSession, tokenHash, userFromToken, requireUser, isAdmin, refreshHolder, siteOrigin };
