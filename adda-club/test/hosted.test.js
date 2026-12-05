// Cups that players host: token-only prize paid by the host and checked on-chain, free entry, disclosed fee, refunds.
process.env.DB_FILE = ':memory:';
process.env.FREE_TOURNAMENTS = 'true'; // these cover the retired free kinds, which only run behind this switch
process.env.TOKEN_MINT = 'MintMate1111111111111111111111111111111111';
process.env.SOLANA_RPC_URL = 'http://127.0.0.1:1';
process.env.TREASURY_ADDRESS = 'Treasury11111111111111111111111111111111111';
process.env.HOST_FEE_PCT = '10';
process.env.HOST_MIN_PRIZE = '100';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const bs58 = require('bs58').default || require('bs58');
const { db } = require('../server/db');
const tourn = require('../server/tournaments');
const hosted = require('../server/hosted');
const payouts = require('../server/payouts');

const MINT = process.env.TOKEN_MINT, TREASURY = process.env.TREASURY_ADDRESS;
function user(name, ageH = 48) {
  const wallet = bs58.encode(crypto.randomBytes(32));
  db.prepare('INSERT INTO users (wallet, username, chips, created_at) VALUES (?,?,?,?)').run(wallet, name, 10000, Date.now() - ageH * 3600e3);
  return db.prepare('SELECT * FROM users WHERE wallet=?').get(wallet);
}
const cupBody = (over = {}) => ({ title: 'Friday cup', game: 'dice', prize: 1000, duration: '1h', maxPlayers: 10, rounds: 20, ...over });

// A fake RPC: each signature maps to a parsed transaction built from token balance changes.
const chain = new Map();
function fakeTx(sig, { from, mint = MINT, to = TREASURY, raw, failed = false, blockTime = Math.floor(Date.now() / 1000), ref }) {
  const bal = (owner, amount, i) => ({ accountIndex: i, mint, owner, uiTokenAmount: { amount: String(amount), decimals: 6 } });
  chain.set(sig, { ref, txn: { blockTime, meta: { err: failed ? { InstructionError: [0, 'x'] } : null,
    preTokenBalances: [bal(from, 10n ** 15n, 1), bal(to, 0n, 2)], postTokenBalances: [bal(from, 10n ** 15n - raw, 1), bal(to, raw, 2)] } } });
}
const fakeConn = {
  getParsedTransaction: async (sig) => chain.get(sig)?.txn || null,
  getSignaturesForAddress: async (ref) => [...chain].filter(([, v]) => v.ref === ref.toBase58()).map(([signature]) => ({ signature, err: null })),
};
payouts.connection = () => fakeConn;
payouts.getMintInfo = async () => ({ decimals: 6 });
const sigOf = () => bs58.encode(crypto.randomBytes(64));
const raw = (n) => BigInt(Math.round(n * 1e6));

test('the fee is added on top of the prize and shown up front', () => {
  // The host pays the pool; 10% of it is the platform fee, winners share the other 90%.
  assert.deepStrictEqual(hosted.quote(1000), { total: 1000, fee: 100, feePct: 10, prize: 900 });
  const o = hosted.options();
  assert.equal(o.feePct, 10);
  assert.equal(o.mint, MINT);
  assert.equal(o.onChain, true);
});

test('creating a cup checks the form', () => {
  const host = user('form');
  assert.throws(() => hosted.create(host, cupBody({ game: 'nope' })), /Pick a game/);
  assert.throws(() => hosted.create(host, cupBody({ title: 'x' })), /3–40/);
  assert.throws(() => hosted.create(host, cupBody({ prize: 5 })), /prize pool must be/);
  assert.throws(() => hosted.create(host, cupBody({ duration: '5d' })), /how long/);
  assert.throws(() => hosted.create(host, cupBody({ maxPlayers: 7 })), /how many players/);
  for (let i = 0; i < 3; i++) hosted.create(host, cupBody());
  assert.throws(() => hosted.create(host, cupBody()), /3 cups at a time/);
});

test('a cup only goes live after a real payment of the token from the host', async () => {
  const host = user('host'), other = user('other');
  const c = hosted.create(host, cupBody());
  assert.equal(c.status, 'funding');
  assert.equal(c.total, 1000);
  assert.equal(c.prize, 900);
  assert.equal(c.fee, 100);
  assert.match(c.url, new RegExp(`^solana:${TREASURY}\\?amount=1000&spl-token=${MINT}&reference=`));
  const t = db.prepare('SELECT * FROM tournaments WHERE id=?').get(c.id);
  assert.throws(() => tourn.join(other, c.id, {}), /host has paid/);
  // Not listed for anyone else while unpaid
  assert.ok(!tourn.list(other.id).some((x) => x.id === c.id));
  assert.ok(tourn.list(host.id).some((x) => x.id === c.id && x.mine));
  assert.throws(() => hosted.pay(other, c.id), /Only the host/);

  const check = (sig) => hosted.checkPayment(fakeConn, sig, t, host.wallet);
  const s1 = sigOf(); fakeTx(s1, { from: host.wallet, mint: 'OtherCoin11111111111111111111111111111111111', raw: raw(1000) });
  assert.match(await check(s1), /full 1000/, 'another token does not count');
  const s2 = sigOf(); fakeTx(s2, { from: host.wallet, raw: raw(999) });
  assert.match(await check(s2), /full 1000/, 'short payment does not count');
  const s3 = sigOf(); fakeTx(s3, { from: other.wallet, raw: raw(1000) });
  assert.match(await check(s3), /your wallet/, 'someone else paying does not count');
  const s4 = sigOf(); fakeTx(s4, { from: host.wallet, raw: raw(1000), failed: true });
  assert.match(await check(s4), /failed/);
  const s5 = sigOf(); fakeTx(s5, { from: host.wallet, raw: raw(1000), blockTime: Math.floor(Date.now() / 1000) - 3600 });
  assert.match(await check(s5), /before this cup/);

  await assert.rejects(hosted.verify(host, c.id), /No payment found/);
  const good = sigOf(); fakeTx(good, { from: host.wallet, raw: raw(1000), ref: c.reference });
  await new Promise((r) => setTimeout(r, 3100)); // checks are rate-limited per cup
  const r = await hosted.verify(host, c.id);
  assert.equal(r.status, 'live');
  assert.equal(r.fundedSig, good);
  assert.equal(db.prepare("SELECT amount FROM ledger WHERE reason='host_fee' AND ref=?").get(String(c.id)).amount, 100);

  // The same payment can't start a second cup.
  const c2 = hosted.create(host, cupBody());
  await assert.rejects(hosted.verify(host, c2.id, { signature: good }), /didn't send the full|another cup/);
  hosted.cancel(host, c2.id);
});

test('free to join, host cannot play, invite-only needs the link', () => {
  const host = user('h2');
  const c = hosted.create(host, cupBody({ inviteOnly: true }));
  db.prepare("UPDATE tournaments SET status='live', starts_at=?, ends_at=?, funded_sig=? WHERE id=?").run(Date.now(), Date.now() + 3600e3, 'sig-' + c.id, c.id);
  const t = db.prepare('SELECT * FROM tournaments WHERE id=?').get(c.id);
  const p = user('p');
  assert.throws(() => tourn.join(host, c.id, {}), /cup you host/);
  assert.throws(() => tourn.join(p, c.id, {}), /invite-only/);
  assert.ok(!tourn.list(p.id).some((x) => x.id === c.id), 'hidden from the public list');
  assert.throws(() => hosted.byInvite(c.id, 'wrong', p.id), /not valid/);
  assert.equal(hosted.byInvite(c.id, t.invite_code, p.id).id, c.id);
  const chipsBefore = p.chips;
  tourn.join(p, c.id, { code: t.invite_code });
  assert.equal(db.prepare('SELECT chips FROM users WHERE id=?').get(p.id).chips, chipsBefore, 'entry is free');
  assert.ok(tourn.list(p.id).some((x) => x.id === c.id), 'visible once joined');
  assert.equal(tourn.get(c.id, p.id).inviteCode, undefined, 'only the host sees the code');
  assert.throws(() => hosted.cancel(host, c.id), /Players have joined/);
});

test('winners are paid in the token, the unwon part goes back to the host', () => {
  const host = user('h3');
  const c = hosted.create(host, cupBody({ prize: 2000 }));
  db.prepare("UPDATE tournaments SET status='live', starts_at=?, ends_at=?, funded_sig=? WHERE id=?").run(Date.now(), Date.now() + 3600e3, 'sig-' + c.id, c.id);
  const [a, b, quitter] = [user('a'), user('b'), user('quitter')];
  for (const u of [a, b, quitter]) tourn.join(u, c.id, {});
  db.prepare('UPDATE entries SET stack=20000 WHERE tournament_id=? AND user_id=?').run(c.id, a.id);
  db.prepare('UPDATE entries SET stack=15000 WHERE tournament_id=? AND user_id=?').run(c.id, b.id);
  for (const u of [a, b]) { db.prepare('UPDATE entries SET rounds_left=0 WHERE tournament_id=? AND user_id=?').run(c.id, u.id); tourn.afterPlay(u.id, c.id); }
  db.prepare('UPDATE tournaments SET ends_at=? WHERE id=?').run(Date.now() - 10000, c.id);
  tourn.settleDue();
  const pays = db.prepare('SELECT user_id, amount, reason FROM payouts WHERE ref=? ORDER BY amount DESC').all(String(c.id));
  // Pool 2000, 10% fee -> winners share 1800. 10 seats: 50% / 30% / 20%. Only two finished, so 3rd place (360) returns to the host.
  assert.deepStrictEqual(pays.map((p) => [p.user_id, p.amount, p.reason]),
    [[a.id, 900, 'cup_prize'], [b.id, 540, 'cup_prize'], [host.id, 360, 'cup_refund']]);
  assert.equal(db.prepare('SELECT status FROM tournaments WHERE id=?').get(c.id).status, 'settled');
});

test('nobody joined: the host gets the whole payment back; unpaid cups expire; late payments are refunded', async () => {
  const host = user('h4');
  const c = hosted.create(host, cupBody());
  db.prepare("UPDATE tournaments SET status='live', starts_at=?, ends_at=?, funded_sig=? WHERE id=?").run(Date.now(), Date.now() + 3600e3, 'sig-' + c.id, c.id);
  assert.deepStrictEqual(hosted.cancel(host, c.id), { ok: true, refunded: 1000 });
  assert.equal(db.prepare("SELECT amount FROM payouts WHERE reason='cup_refund' AND ref=?").get(String(c.id)).amount, 1000);

  const late = hosted.create(host, cupBody());
  db.prepare('UPDATE tournaments SET created_at=? WHERE id=?').run(Date.now() - 2 * 3600e3, late.id);
  tourn.settleDue();
  assert.equal(db.prepare('SELECT status FROM tournaments WHERE id=?').get(late.id).status, 'cancelled');
  const sig = sigOf(); fakeTx(sig, { from: host.wallet, raw: raw(1000), ref: late.reference, blockTime: Math.floor((Date.now() - 2 * 3600e3) / 1000) + 5 });
  const r = await hosted.verify(host, late.id);
  assert.equal(r.status, 'refunded');
  assert.equal(db.prepare("SELECT amount FROM payouts WHERE reason='cup_refund' AND ref=?").get(String(late.id)).amount, 1000);
});
