// Wallet login: the server sends a one-time message, the wallet signs it,
// the server checks the signature. No passwords, no private keys ever leave the wallet.
const crypto = require('crypto');
const nacl = require('tweetnacl');
const bs58 = require('bs58').default || require('bs58');
const { db } = require('./db');
const config = require('./config');

const nonces = new Map(); // nonce -> expiry

function loginMessage(nonce, domain) {
  return `${config.appName} wants you to sign in with your Solana wallet.\n\n` +
    `This only proves you own this wallet. It does not send a transaction or cost anything.\n\n` +
    `Domain: ${domain}\nNonce: ${nonce}`;
}

function newNonce() {
  const n = crypto.randomBytes(16).toString('hex');
  nonces.set(n, Date.now() + 5 * 60 * 1000);
  for (const [k, exp] of nonces) if (exp < Date.now()) nonces.delete(k);
  return n;
}

function verifyLogin({ wallet, signature, nonce, domain }) {
  const exp = nonces.get(nonce);
  if (!exp || exp < Date.now()) throw Object.assign(new Error('Login expired, try again'), { status: 400 });
  nonces.delete(nonce);
  let pub, sig;
  try { pub = bs58.decode(wallet); sig = Buffer.from(signature, 'base64'); } catch { throw Object.assign(new Error('Bad signature'), { status: 400 }); }
  if (pub.length !== 32 || sig.length !== 64) throw Object.assign(new Error('Bad signature'), { status: 400 });
  const msg = new TextEncoder().encode(loginMessage(nonce, domain));
  if (!nacl.sign.detached.verify(msg, new Uint8Array(sig), pub)) throw Object.assign(new Error('Signature does not match wallet'), { status: 401 });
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

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(token, userId, Date.now());
  return token;
}

const SESSION_TTL = 30 * 24 * 3600 * 1000;
function userFromToken(token) {
  if (!token) return null;
  const s = db.prepare('SELECT * FROM sessions WHERE token = ?').get(String(token));
  if (!s || s.created_at + SESSION_TTL < Date.now()) return null;
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(s.user_id);
  if (!u || u.banned) return null;
  return u;
}

function requireUser(req, res, next) {
  const h = req.headers.authorization || '';
  const u = userFromToken(h.startsWith('Bearer ') ? h.slice(7) : null);
  if (!u) return res.status(401).json({ error: 'Please connect your wallet' });
  req.user = u;
  next();
}

function isAdmin(u) { return u && config.admins.includes(String(u.wallet).toUpperCase()); }

// Holder badge: read the wallet's balance of TOKEN_MINT from a Solana RPC.
async function refreshHolder(user) {
  if (!config.tokenMint || !config.solanaRpc) return user.is_holder;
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

module.exports = { loginMessage, newNonce, verifyLogin, userForWallet, createSession, userFromToken, requireUser, isAdmin, refreshHolder };
