// Email accounts (one per email and phone, permanent username), wallet linking, and gifts with a 5% fee.
process.env.DB_FILE = ':memory:';
process.env.TOKEN_PRICE_USD = '0.01';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const bs58 = require('bs58').default || require('bs58');
const { db, adjust } = require('../server/db');
require('../server/tournaments');
const accounts = require('../server/accounts');
const gifts = require('../server/gifts');
const wallet = require('../server/wallet');
const payouts = require('../server/payouts');

const form = (over = {}) => ({ email: 'ann@example.com', password: 'correct horse', phone: '+1 (555) 123-4567', username: 'ann', adult: true, ...over });
const bal = (u) => db.prepare('SELECT token_balance AS t FROM users WHERE id=?').get(u.id).t;

test('sign-up checks every field and stores only a password hash', async () => {
  await assert.rejects(() => accounts.signup(form({ email: 'nope' })), /valid email/);
  await assert.rejects(() => accounts.signup(form({ password: 'short' })), /at least 8/);
  await assert.rejects(() => accounts.signup(form({ phone: '12' })), /phone number/);
  await assert.rejects(() => accounts.signup(form({ username: 'a b' })), /3–20/);
  await assert.rejects(() => accounts.signup(form({ username: 'admin' })), /reserved/);
  await assert.rejects(() => accounts.signup(form({ adult: false })), /18 or older/);
  const u = await accounts.signup(form({ email: '  Ann@Example.com ' }));
  assert.equal(u.email, 'ann@example.com'); assert.equal(u.phone, '+15551234567'); assert.equal(u.username, 'ann'); assert.equal(u.chips, 10000);
  assert.ok(u.pass_hash.startsWith('scrypt$') && !u.pass_hash.includes('correct horse'));
  assert.equal(accounts.hasWallet(u), false);
});

test('one account per email, per phone and per username', async () => {
  await assert.rejects(() => accounts.signup(form({ username: 'ann2', phone: '+15550000001' })), /email already has an account/);
  await assert.rejects(() => accounts.signup(form({ email: 'b@example.com', username: 'ann2' })), /phone number already has an account/);
  await assert.rejects(() => accounts.signup(form({ email: 'b@example.com', phone: '+15550000002', username: 'ANN' })), /username is taken/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 1, 'failed sign-ups leave nothing behind');
});

test('log in with email and password; guesses are limited', async () => {
  assert.equal((await accounts.login({ email: 'ANN@example.com', password: 'correct horse' })).username, 'ann');
  await assert.rejects(() => accounts.login({ email: 'ann@example.com', password: 'wrong' }), /Wrong email or password/);
  await assert.rejects(() => accounts.login({ email: 'nobody@example.com', password: 'x' }), /Wrong email or password/);
  for (let i = 0; i < 8; i++) await assert.rejects(() => accounts.login({ email: 'spam@example.com', password: 'x' }), /Wrong email|Too many/);
  await assert.rejects(() => accounts.login({ email: 'spam@example.com', password: 'x' }), /Too many tries/);
  // Someone guessing from another network can't lock the real owner out.
  for (let i = 0; i < 9; i++) await assert.rejects(() => accounts.login({ email: 'ann@example.com', password: 'x' }, { ip: '6.6.6.6' }), /Wrong email|Too many/);
  assert.equal((await accounts.login({ email: 'ann@example.com', password: 'correct horse' }, { ip: '1.2.3.4' })).username, 'ann');
  for (let i = 0; i < 4; i++) await accounts.signup(form({ email: `ip${i}@example.com`, phone: '+1555111000' + i, username: 'ipuser' + i }), { ip: '9.9.9.9' });
  assert.equal((await accounts.signup(form({ email: 'ip4@example.com', phone: '+15551110004', username: 'ipuser4' }), { ip: '9.9.9.9' })).username, 'ipuser4');
  await assert.rejects(() => accounts.signup(form({ email: 'ip5@example.com', phone: '+15551110005', username: 'ipuser5' }), { ip: '9.9.9.9' }), /Too many new accounts/);
});

test('change password', async () => {
  const u = await accounts.login({ email: 'ann@example.com', password: 'correct horse' });
  await assert.rejects(() => accounts.changePassword(u, { current: 'nope', next: 'new password 1' }), /current password is wrong/);
  const auth = require('../server/auth');
  const here = auth.createSession(u.id), other = auth.createSession(u.id);
  await accounts.changePassword(u, { current: 'correct horse', next: 'new password 1' }, auth.tokenHash(here));
  assert.ok(auth.userFromToken(here), 'this device stays logged in');
  assert.equal(auth.userFromToken(other), null, 'other devices are logged out');
  await assert.rejects(() => accounts.login({ email: 'ann@example.com', password: 'correct horse' }), /Wrong email or password/);
  assert.equal((await accounts.login({ email: 'ann@example.com', password: 'new password 1' })).id, u.id);
});

test('a wallet is optional: without one no deposit, withdrawal or on-chain payout; it can be linked once', async () => {
  const u = db.prepare("SELECT * FROM users WHERE username='ann'").get();
  adjust(u.id, 'token', 1000, 'test', null);
  assert.throws(() => wallet.withdraw(u, { amount: 100 }), /Link a wallet/);
  assert.equal(wallet.info(u, 'GB').wallet, null);
  payouts.queue(u.id, 5, 'test_prize', null);
  assert.equal(db.prepare("SELECT status FROM payouts WHERE user_id=? AND reason='test_prize'").get(u.id).status, 'skipped');
  const taken = bs58.encode(crypto.randomBytes(32));
  db.prepare('INSERT INTO users (wallet, chips, created_at) VALUES (?,?,?)').run(taken, 0, Date.now());
  assert.throws(() => accounts.linkWallet(u, taken), /already has its own account/);
  const mine = bs58.encode(crypto.randomBytes(32));
  const linked = accounts.linkWallet(u, mine);
  assert.equal(linked.wallet, mine); assert.equal(accounts.hasWallet(linked), true); assert.equal(linked.username, 'ann');
  assert.throws(() => accounts.linkWallet(linked, bs58.encode(crypto.randomBytes(32))), /already has a wallet/);
  assert.equal(wallet.withdraw(linked, { amount: 100 }).wallet, mine);
});

test('gifts move tokens between players and keep a 5% fee', async () => {
  const a = db.prepare("SELECT * FROM users WHERE username='ann'").get(), b = db.prepare("SELECT * FROM users WHERE username='ipuser0'").get();
  const startA = bal(a);
  assert.deepEqual(gifts.quote(100), { amount: 100, fee: 5, feePct: 5, receives: 95 });
  const r = gifts.send(a, { to: b.id, gift: 'teddy', note: ' gg ' });
  assert.equal(r.amount, 100); assert.equal(r.fee, 5); assert.equal(r.receives, 95); assert.equal(r.note, 'gg'); assert.equal(r.item.name, 'Teddy');
  assert.equal(bal(a), startA - 100); assert.equal(bal(b), 95);
  assert.equal(db.prepare("SELECT amount FROM ledger WHERE reason='gift_fee' AND ref=?").get(String(r.id)).amount, 5);
  const c = gifts.send(a, { to: b.id, amount: 33.3 });
  assert.equal(c.fee, 1.665); assert.equal(c.receives, 31.635); assert.equal(c.item, null);
  assert.throws(() => gifts.send(a, { to: a.id, amount: 10 }), /to yourself/);
  assert.throws(() => gifts.send(a, { to: 99999, amount: 10 }), /not found/);
  assert.throws(() => gifts.send(a, { to: b.id, amount: 0.1 }), /smallest gift/);
  assert.throws(() => gifts.send(a, { to: b.id, gift: 'yacht' }), /Pick a gift/);
  assert.throws(() => gifts.send(a, { to: b.id, amount: 1e9 }), /You need/);
  assert.throws(() => gifts.send(a, { to: b.id, amount: 10 }, { blocked: () => true }), /can't send gifts to this player/);
  const h = wallet.history(b.id).filter((x) => x.type === 'gift_received');
  assert.equal(h.length, 2); assert.equal(h[0].who, 'ann');
  assert.equal(gifts.options(a).sentToday, 133.3);
});
