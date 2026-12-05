// Deposits and withdrawals of the token: on-chain checks, crediting once, withdrawing only to your own wallet.
process.env.DB_FILE = ':memory:';
process.env.PAID_MODE = 'true';
process.env.TOKEN_PRICE_USD = '0.01';
process.env.TOKEN_MINT = 'MintMate1111111111111111111111111111111111';
process.env.SOLANA_RPC_URL = 'http://127.0.0.1:1';
process.env.TREASURY_ADDRESS = 'Treasury11111111111111111111111111111111111';
process.env.PAYOUT_AUTO_APPROVE_MAX = '2000';
process.env.WITHDRAW_DAILY_MAX = '10000';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const bs58 = require('bs58').default || require('bs58');
const { db, adjust } = require('../server/db');
const payouts = require('../server/payouts');
const wallet = require('../server/wallet');

const MINT = process.env.TOKEN_MINT, TREASURY = process.env.TREASURY_ADDRESS;
function user(name) {
  const w = bs58.encode(crypto.randomBytes(32));
  db.prepare('INSERT INTO users (wallet, username, chips, created_at) VALUES (?,?,?,?)').run(w, name, 10000, Date.now() - 48 * 3600e3);
  return db.prepare('SELECT * FROM users WHERE wallet=?').get(w);
}
const bal = (u) => db.prepare('SELECT token_balance AS t FROM users WHERE id=?').get(u.id).t;

// A fake RPC: each signature maps to a parsed transaction built from token balance changes.
const chain = new Map();
function fakeTx(sig, { from, mint = MINT, to = TREASURY, raw, failed = false, blockTime = Math.floor(Date.now() / 1000), ref }) {
  const b = (owner, amount, i) => ({ accountIndex: i, mint, owner, uiTokenAmount: { amount: String(amount), decimals: 6 } });
  chain.set(sig, { ref, txn: { blockTime, meta: { err: failed ? { InstructionError: [0, 'x'] } : null,
    preTokenBalances: [b(from, 10n ** 15n, 1), b(to, 0n, 2)], postTokenBalances: [b(from, 10n ** 15n - raw, 1), b(to, raw, 2)] } } });
}
payouts.connection = () => ({
  getParsedTransaction: async (sig) => chain.get(sig)?.txn || null,
  getSignaturesForAddress: async (ref) => [...chain].filter(([, v]) => v.ref === ref.toBase58()).map(([signature]) => ({ signature, err: null })),
});
payouts.getMintInfo = async () => ({ decimals: 6 });
const sigOf = () => bs58.encode(crypto.randomBytes(64));
const raw = (n) => BigInt(Math.round(n * 1e6));
const GB = { country: 'GB' };

test('a deposit request gives a payment link and checks the amount and region', () => {
  const u = user('ann');
  assert.throws(() => wallet.createDeposit(u, { amount: 1 }, GB), /Deposits are 10/);
  assert.throws(() => wallet.createDeposit(u, { amount: 500 }, { country: 'IN' }), /not available in your region/);
  assert.throws(() => wallet.createDeposit(u, { amount: 500 }, {}), /not available in your region/);
  const d = wallet.createDeposit(u, { amount: 500 }, GB);
  assert.equal(d.status, 'pending');
  assert.match(d.url, new RegExp(`^solana:${TREASURY}\\?amount=500&spl-token=${MINT}&reference=`));
  assert.equal(bal(u), 0, 'nothing is credited until the payment is seen');
  assert.throws(() => wallet.getDeposit(user('eve'), d.id), /not found/);
  assert.throws(() => wallet.simulateDeposit(u, d.id), /Real payments only/);
});

test('only a real payment of the token from your own wallet is credited, once', async () => {
  const u = user('bob'), other = user('mallory');
  const d = wallet.createDeposit(u, { amount: 500 }, GB);
  await assert.rejects(wallet.verifyDeposit(u, d.id), /No payment found/);
  const wait = () => db.prepare('SELECT 1').get() && new Promise((r) => setTimeout(r, 3100));
  const bad = async (opts, re) => { const s = sigOf(); fakeTx(s, opts); const r = await wallet.checkPayment(payouts.connection(), s, db.prepare('SELECT * FROM deposits WHERE id=?').get(d.id), u.wallet); assert.match(r.why, re); };
  await bad({ from: u.wallet, raw: raw(500), failed: true }, /failed on-chain/);
  await bad({ from: u.wallet, raw: raw(500), mint: 'OtherMint111111111111111111111111111111111' }, /didn't send any/);
  await bad({ from: u.wallet, raw: raw(500), to: other.wallet }, /didn't send any/);
  await bad({ from: other.wallet, raw: raw(500) }, /didn't come from your signed-in wallet/);
  await bad({ from: u.wallet, raw: raw(500), blockTime: Math.floor(Date.now() / 1000) - 3600 }, /before this deposit/);
  assert.equal(bal(u), 0);
  // The real one: found by its reference. The player sent a bit less than asked; the balance gets what arrived.
  const good = sigOf(); fakeTx(good, { from: u.wallet, raw: raw(480.5), ref: d.reference });
  await wait();
  const r = await wallet.verifyDeposit(u, d.id);
  assert.equal(r.status, 'credited'); assert.equal(r.credited, 480.5); assert.equal(bal(u), 480.5);
  // Checking again, or reusing the same payment for another deposit, adds nothing.
  await wallet.verifyDeposit(u, d.id);
  const d2 = wallet.createDeposit(u, { amount: 480.5 }, GB);
  await assert.rejects(wallet.verifyDeposit(u, d2.id, { signature: good }), /already been used/);
  assert.equal(bal(u), 480.5);
  assert.equal(db.prepare("SELECT amount FROM ledger WHERE user_id=? AND reason='deposit'").get(u.id).amount, 480.5);
});

test('a payment that lands after the page was closed or the request cancelled is still credited by the sweep', async () => {
  const u = user('cat');
  const d = wallet.createDeposit(u, { amount: 300 }, GB);
  wallet.cancelDeposit(u, d.id);
  fakeTx(sigOf(), { from: u.wallet, raw: raw(300), ref: d.reference });
  const seen = [];
  await wallet.sweep((r) => seen.push(r.id));
  assert.equal(bal(u), 300); assert.deepEqual(seen, [d.id]);
  await wallet.sweep(); assert.equal(bal(u), 300);
});

test('withdrawals leave the balance at once and go only to the signed-in wallet', () => {
  const u = user('dan'); adjust(u.id, 'token', 5000, 'test', null);
  assert.throws(() => wallet.withdraw(u, { amount: 5 }), /smallest withdrawal/);
  assert.throws(() => wallet.withdraw(u, { amount: 6000 }), /You have 5,000/);
  const small = wallet.withdraw(u, { amount: 1500, wallet: 'SomeoneElse' });
  assert.equal(small.status, 'approved', 'small ones go out automatically'); assert.equal(small.wallet, u.wallet); assert.equal(bal(u), 3500);
  assert.equal(db.prepare('SELECT wallet FROM payouts WHERE id=?').get(small.id).wallet, u.wallet);
  const big = wallet.withdraw(u, { amount: 3000 });
  assert.equal(big.status, 'pending', 'big ones wait for a moderator'); assert.equal(bal(u), 500);
  // The player can take a waiting one back; one already on its way cannot be cancelled.
  assert.throws(() => wallet.cancelWithdrawal(u, small.id), /can't be cancelled/);
  assert.throws(() => wallet.cancelWithdrawal(user('eve2'), big.id), /not found/);
  wallet.cancelWithdrawal(u, big.id);
  assert.equal(bal(u), 3500);
  assert.throws(() => wallet.cancelWithdrawal(u, big.id), /can't be cancelled/);
  // A moderator rejecting one refunds it too.
  const again = wallet.withdraw(u, { amount: 3000 });
  payouts.setStatus(again.id, 'rejected');
  assert.equal(bal(u), 3500);
  assert.throws(() => payouts.setStatus(again.id, 'rejected'), /Can't change/);
  assert.equal(bal(u), 3500, 'never refunded twice');
});

test('daily withdrawal limit, banned accounts and history', () => {
  const u = user('fay'); adjust(u.id, 'token', 50000, 'test', null);
  wallet.withdraw(u, { amount: 2000 }); wallet.withdraw(u, { amount: 2000 }); wallet.withdraw(u, { amount: 2000 });
  assert.throws(() => wallet.withdraw(u, { amount: 5000 }), /up to 10,000/);
  wallet.withdraw(u, { amount: 4000 });
  const info = wallet.info(u, 'GB');
  assert.equal(info.balance, 40000); assert.equal(info.withdrawnToday, 10000); assert.equal(info.depositsClosed, null);
  assert.equal(info.history.filter((h) => h.type === 'withdrawal').length, 4);
  assert.equal(wallet.info(u, 'IN').depositsClosed, 'Deposits are not available in your region');
  const b = user('ban'); adjust(b.id, 'token', 1000, 'test', null); db.prepare('UPDATE users SET banned=1 WHERE id=?').run(b.id);
  assert.throws(() => wallet.withdraw(b, { amount: 100 }), /suspended/);
});
