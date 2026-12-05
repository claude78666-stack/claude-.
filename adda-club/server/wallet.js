// Deposits and withdrawals for the in-app token balance (what tournament entries are paid from).
//
// Deposit: the player asks for an amount and gets a one-off "reference" key plus a Solana Pay link
// (solana:<treasury>?amount=..&spl-token=<mint>&reference=<ref>). The server finds the payment by
// that reference and credits it only if it:
//   - succeeded on-chain and is newer than the request,
//   - moved TOKEN_MINT (no other token) into the treasury,
//   - came out of the player's own signed-in wallet,
//   - has not been used before (for a deposit or a hosted cup).
// The balance is credited with what actually ARRIVED in the treasury, not what was asked for.
//
// Withdrawal: the amount leaves the balance at once and is queued as a payout to the wallet the
// player signed in with (never any other address). It then follows the payout rules: small ones go
// automatically, bigger ones wait for an admin, the daily cap applies. A rejected or cancelled
// withdrawal goes back to the balance.
const crypto = require('crypto');
const { db, tx, adjust } = require('./db');
const config = require('./config');
const payouts = require('./payouts');
const price = require('./price');
require('./tournaments'); // makes sure the tournaments table has funded_sig (checked so one payment can't be used twice)

db.exec(`CREATE TABLE IF NOT EXISTS deposits (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, amount REAL NOT NULL, credited REAL NOT NULL DEFAULT 0,
  reference TEXT NOT NULL UNIQUE, status TEXT NOT NULL, tx_sig TEXT UNIQUE, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_deposits_user ON deposits(user_id, id DESC);`);

const W = config.wallet;
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const round6 = (n) => Math.floor(n * 1e6 + 1e-6) / 1e6;
const sym = () => '$' + config.tokenSymbol;
const onChain = () => !!(config.tokenMint && config.solanaRpc && payouts.treasuryAddress());
const canSimulate = () => !onChain() && config.demoLogin;
const isDemo = (u) => String(u.wallet).startsWith('DEMO');
const { hasWallet } = require('./accounts');
const needWallet = (u) => { if (!hasWallet(u) && !(isDemo(u) && canSimulate())) throw err('Link a wallet to your account first (Profile → Edit profile)', 403); };
const expired = (d) => Date.now() > d.created_at + W.depositMinutes * 60000;

function depositsOpen(country) {
  if (canSimulate()) return null;
  if (!onChain()) return 'Deposits open once the token and treasury are set up';
  if (!config.paidMode) return 'Deposits are not open yet';
  if (!country || config.paidBlockedCountries.includes(country)) return 'Deposits are not available in your region';
  return null;
}

function info(user, country) {
  const u = db.prepare('SELECT token_balance FROM users WHERE id=?').get(user.id);
  const p = price.get();
  return {
    balance: u.token_balance, price: p, symbol: config.tokenSymbol, wallet: hasWallet(user) || isDemo(user) ? user.wallet : null, mint: config.tokenMint || null,
    depositsClosed: depositsOpen(country), canSimulate: canSimulate(), payoutsLive: payouts.enabled(),
    minDeposit: W.minDeposit, maxDeposit: W.maxDeposit, minWithdraw: W.minWithdraw, autoApproveMax: config.payouts.autoApproveMax,
    withdrawnToday: withdrawnToday(user.id), withdrawDailyMax: W.withdrawDailyMax,
    history: history(user.id),
  };
}
// What a player sees about a withdrawal. Raw network errors stay in the admin view (they can name the RPC provider).
function withdrawalNote(p) {
  const e = String(p.error || '');
  if (e.startsWith('demo') || e === 'cancelled by you') return e;
  if (p.status === 'sent') return null;
  if (e.startsWith('not sent')) return 'Sending is delayed. It will be retried automatically.';
  if (e.startsWith('check explorer')) return 'The network was slow to confirm. Our team is checking it.';
  if (p.status === 'rejected') return 'Not approved. The amount was returned to your balance.';
  return null;
}
function history(userId) {
  const dep = db.prepare("SELECT id, amount, credited, status, tx_sig, created_at FROM deposits WHERE user_id=? AND status <> 'expired' ORDER BY id DESC LIMIT 30").all(userId)
    .map((d) => ({ type: 'deposit', id: d.id, amount: d.status === 'credited' ? d.credited : d.amount, status: d.status, sig: d.tx_sig && !d.tx_sig.startsWith('demo-') ? d.tx_sig : null, at: d.created_at }));
  const wd = db.prepare("SELECT id, amount, status, tx_sig, error, created_at FROM payouts WHERE user_id=? AND reason='withdrawal' ORDER BY id DESC LIMIT 30").all(userId)
    .map((p) => ({ type: 'withdrawal', id: p.id, amount: p.amount, status: p.status, sig: p.tx_sig, note: withdrawalNote(p), at: p.created_at }));
  return [...dep, ...wd, ...require('./gifts').history(userId)].sort((a, b) => b.at - a.at).slice(0, 40);
}

// ----- deposits -----
function payInfo(d) {
  const to = payouts.treasuryAddress();
  const q = new URLSearchParams({ amount: String(d.amount), 'spl-token': config.tokenMint || '', reference: d.reference, label: config.appName, message: `Add ${d.amount} ${sym()} to your ${config.appName} balance` });
  return { id: d.id, amount: d.amount, credited: d.credited, status: d.status, symbol: config.tokenSymbol, to, reference: d.reference,
    url: onChain() ? `solana:${to}?${q}` : null, canSimulate: canSimulate(), payBy: d.created_at + W.depositMinutes * 60000 };
}
function own(user, id) {
  const d = db.prepare('SELECT * FROM deposits WHERE id=?').get(id);
  if (!d || d.user_id !== user.id) throw err('Deposit not found', 404);
  return d;
}
function createDeposit(user, body = {}, { country } = {}) {
  const closed = depositsOpen(country);
  if (closed) throw err(closed, 403);
  needWallet(user);
  const amount = round6(Number(body.amount));
  if (!(amount >= W.minDeposit) || amount > W.maxDeposit) throw err(`Deposits are ${W.minDeposit.toLocaleString('en-US')}–${W.maxDeposit.toLocaleString('en-US')} ${sym()}`);
  return tx(() => {
    db.prepare("UPDATE deposits SET status='expired', updated_at=? WHERE user_id=? AND status='pending' AND created_at < ?").run(Date.now(), user.id, Date.now() - W.depositMinutes * 60000);
    if (db.prepare("SELECT COUNT(*) AS n FROM deposits WHERE user_id=? AND status='pending'").get(user.id).n >= 3) throw err('Finish or cancel your open deposits first', 429);
    const ref = onChain() ? payouts.libs().web3.Keypair.generate().publicKey.toBase58() : 'demo-' + crypto.randomBytes(8).toString('hex');
    const now = Date.now();
    const id = Number(db.prepare("INSERT INTO deposits (user_id, amount, reference, status, created_at, updated_at) VALUES (?,?,?,'pending',?,?)").run(user.id, amount, ref, now, now).lastInsertRowid);
    return payInfo(db.prepare('SELECT * FROM deposits WHERE id=?').get(id));
  });
}
const getDeposit = (user, id) => payInfo(own(user, id));
async function qrSvg(user, id) {
  const p = getDeposit(user, id);
  if (!p.url) throw err('No payment link in demo mode');
  return require('qrcode').toString(p.url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0e0a1f', light: '#ffffff' } });
}
function cancelDeposit(user, id) {
  const d = own(user, id);
  if (d.status !== 'pending') throw err('This deposit is already finished');
  // Kept as 'cancelled' (not deleted) so a payment that still arrives can be found and credited by its reference.
  db.prepare("UPDATE deposits SET status='cancelled', updated_at=? WHERE id=?").run(Date.now(), id);
  return { ok: true };
}

// Credits a deposit once. The unique index on tx_sig stops one payment being counted twice.
function credit(d, sig, amount) {
  return tx(() => {
    const cur = db.prepare('SELECT * FROM deposits WHERE id=?').get(d.id);
    if (cur.status === 'credited') return cur;
    if (db.prepare('SELECT 1 FROM deposits WHERE tx_sig=?').get(sig) || db.prepare('SELECT 1 FROM tournaments WHERE funded_sig=?').get(sig)) throw err('That payment has already been used');
    db.prepare("UPDATE deposits SET status='credited', credited=?, tx_sig=?, updated_at=? WHERE id=?").run(amount, sig, Date.now(), d.id);
    adjust(d.user_id, 'token', amount, 'deposit', d.id);
    return db.prepare('SELECT * FROM deposits WHERE id=?').get(d.id);
  });
}

// Checks one transaction against a deposit. Returns { amount } (whole tokens that reached the treasury) or { why }.
async function checkPayment(conn, sig, d, wallet) {
  const txn = await conn.getParsedTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
  if (!txn) return { why: 'Transaction not found yet. Wait a few seconds and check again' };
  if (txn.meta?.err) return { why: 'That transaction failed on-chain' };
  if (txn.blockTime && txn.blockTime * 1000 < d.created_at - 120000) return { why: 'That payment was made before this deposit was started' };
  const { decimals } = await payouts.getMintInfo(conn);
  const change = (owner) => {
    const sum = (list) => (list || []).filter((b) => b.mint === config.tokenMint && b.owner === owner).reduce((a, b) => a + BigInt(b.uiTokenAmount.amount), 0n);
    return sum(txn.meta.postTokenBalances) - sum(txn.meta.preTokenBalances);
  };
  const got = change(payouts.treasuryAddress());
  if (got <= 0n) return { why: `That payment didn't send any ${sym()} to ${config.appName}` };
  if (change(wallet) >= 0n) return { why: "That payment didn't come from your signed-in wallet" };
  const amount = round6(Number(got) / 10 ** decimals);
  if (!(amount > 0)) return { why: 'That payment is too small to count' };
  return { amount };
}

const lastCheck = new Map();
setInterval(() => { const now = Date.now(); for (const [k, t] of lastCheck) if (now - t > 60e3) lastCheck.delete(k); }, 600e3).unref(); // forget old entries
async function verifyDeposit(user, id, { signature } = {}) {
  const d = own(user, id);
  if (d.status === 'credited') return payInfo(d);
  if (!onChain()) throw err('Payments are checked on-chain once the token is set up. In the demo use "Simulate payment"');
  if (Date.now() - (lastCheck.get(id) || 0) < 3000) throw err('Checking… try again in a few seconds', 429);
  lastCheck.set(id, Date.now());
  try { return payInfo(await findAndCredit(d, user.wallet, signature)); }
  catch (e) { if (e.status) throw e; console.error('deposit check', e.message); throw err("Couldn't reach the Solana network. Try again in a moment", 503); }
}
async function findAndCredit(d, wallet, signature) {
  const conn = payouts.connection();
  let hit = null, why = 'No payment found yet. After paying, wait a few seconds and check again';
  if (signature) {
    if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(String(signature))) throw err("That doesn't look like a transaction signature");
    const r = await checkPayment(conn, String(signature), d, wallet);
    if (r.amount) hit = { sig: String(signature), amount: r.amount }; else why = r.why;
  } else {
    const { web3 } = payouts.libs();
    for (const s of await conn.getSignaturesForAddress(new web3.PublicKey(d.reference), { limit: 10 }, 'confirmed')) {
      if (s.err) continue;
      const r = await checkPayment(conn, s.signature, d, wallet);
      if (r.amount) { hit = { sig: s.signature, amount: r.amount }; break; }
      why = r.why;
    }
  }
  if (!hit) throw err(why, 402);
  return credit(d, hit.sig, hit.amount);
}
function simulateDeposit(user, id) {
  if (!canSimulate()) throw err('Real payments only', 403);
  const d = own(user, id);
  if (d.status !== 'pending') throw err('This deposit is already finished');
  return payInfo(credit(d, 'demo-' + crypto.randomBytes(16).toString('hex'), d.amount));
}

// Background sweep: credits recent deposits even if the player closed the page after paying.
let sweeping = false;
async function sweep(onCredited) {
  if (sweeping || !onChain()) return;
  sweeping = true;
  try {
    const rows = db.prepare("SELECT d.*, u.wallet FROM deposits d JOIN users u ON u.id=d.user_id WHERE d.status IN ('pending','cancelled') AND d.created_at > ? ORDER BY d.id DESC LIMIT 15").all(Date.now() - 6 * 3600e3);
    for (const d of rows) {
      try { const r = await findAndCredit(d, d.wallet); onCredited && onCredited(r); }
      catch (e) { if (!e.status) break; /* RPC trouble: try again next round */ }
    }
  } finally { sweeping = false; }
}
function start({ onCredited } = {}) { setInterval(() => sweep(onCredited).catch(() => {}), 30000).unref(); }

// ----- withdrawals -----
const withdrawnToday = (userId) => db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM payouts WHERE user_id=? AND reason='withdrawal' AND status NOT IN ('rejected') AND created_at > ?").get(userId, Date.now() - 864e5).s;

function withdraw(user, body = {}) {
  const amount = round6(Number(body.amount));
  if (!(amount >= W.minWithdraw)) throw err(`The smallest withdrawal is ${W.minWithdraw.toLocaleString('en-US')} ${sym()}`);
  needWallet(user);
  return tx(() => {
    const u = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
    if (u.banned) throw err('This account is suspended', 403);
    if (amount > u.token_balance + 1e-9) throw err(`You have ${u.token_balance.toLocaleString('en-US')} ${sym()} to withdraw`);
    if (withdrawnToday(user.id) + amount > W.withdrawDailyMax) throw err(`You can withdraw up to ${W.withdrawDailyMax.toLocaleString('en-US')} ${sym()} a day`, 429);
    adjust(user.id, 'token', -amount, 'withdrawal', null);
    const now = Date.now();
    if (isDemo(u)) {
      // Local demo: nothing is sent anywhere, the request is just recorded as done.
      db.prepare("INSERT INTO payouts (user_id, wallet, amount, reason, status, error, created_at, updated_at) VALUES (?,?,?,'withdrawal','sent','demo: nothing was sent',?,?)").run(u.id, u.wallet, amount, now, now);
    } else payouts.queue(u.id, amount, 'withdrawal', null);
    const p = db.prepare("SELECT id, amount, status FROM payouts WHERE user_id=? AND reason='withdrawal' ORDER BY id DESC LIMIT 1").get(u.id);
    return { ...p, balance: u.token_balance - amount, wallet: u.wallet };
  });
}
// A withdrawal still waiting for approval can be taken back.
function cancelWithdrawal(user, id) {
  return tx(() => {
    const p = db.prepare("SELECT * FROM payouts WHERE id=? AND user_id=? AND reason='withdrawal'").get(id, user.id);
    if (!p) throw err('Withdrawal not found', 404);
    if (p.status !== 'pending') throw err(p.status === 'sent' ? 'This withdrawal has already been sent' : 'This withdrawal is already on its way and can\'t be cancelled');
    db.prepare("UPDATE payouts SET status='rejected', error='cancelled by you', updated_at=? WHERE id=?").run(Date.now(), id);
    adjust(user.id, 'token', p.amount, 'withdrawal_refund', id);
    return { ok: true };
  });
}

module.exports = { info, history, createDeposit, getDeposit, qrSvg, cancelDeposit, verifyDeposit, simulateDeposit, checkPayment, sweep, start, withdraw, cancelWithdrawal, depositsOpen };
