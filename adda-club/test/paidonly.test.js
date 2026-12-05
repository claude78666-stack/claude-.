// Tournaments are paid only: token entry, skill games only. Everything else is solo play with free chips.
process.env.DB_FILE = ':memory:';
process.env.PAID_MODE = 'true';
process.env.TOKEN_PRICE_USD = '0.01';
const test = require('node:test');
const assert = require('node:assert');
const { db, adjust } = require('../server/db');
const tourn = require('../server/tournaments');
const hosted = require('../server/hosted');
const Skill = require('../shared/skill');

let n = 0;
function user(name, tokens = 0) {
  db.prepare('INSERT INTO users (wallet, username, chips, created_at) VALUES (?,?,?,?)').run('W' + (++n) + name, name, 10000, Date.now() - 48 * 3600e3);
  const u = db.prepare('SELECT * FROM users WHERE username=?').get(name);
  if (tokens) adjust(u.id, 'token', tokens, 'test_deposit', null);
  return db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
}
const bal = (u) => db.prepare('SELECT token_balance AS t, chips AS c FROM users WHERE id=?').get(u.id);

test('only token-entry skill tournaments exist', () => {
  const list = tourn.list(0);
  assert.ok(list.length >= 6);
  for (const t of list) {
    assert.equal(t.kind, 'skill'); assert.equal(t.currency, 'token'); assert.ok(t.entryFee > 0, 'no free entry'); assert.equal(t.entryFee, t.entryUsd / 0.01, 'dollars converted at the price');
    assert.ok(['math', 'g2048'].includes(t.game));
  }
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM tournaments WHERE kind IN ('freeroll','sitgo','hosted') OR currency='chips'").get().n, 0);
});

test('free kinds cannot be made or joined, and old lobbies are refunded', () => {
  const a = user('alice', 500);
  assert.throws(() => tourn.createMine(a, { title: 'Chip night', game: 'dice', entry: 100, maxPlayers: 2, rounds: 10, window: '10m' }), /Free tournaments have ended/);
  assert.throws(() => hosted.create(a, { title: 'My cup', game: 'dice', prize: 1000 }), /Free cups have ended/);
  // A chip lobby left over from before the change, with one paid seat.
  const id = tourn.insertT({ kind: 'sitgo', game: 'dice', currency: 'chips', fee: 1000, max: 5, window: 60000, stack: 10000, rounds: 30, minBet: 100, maxBet: 1000 });
  adjust(a.id, 'chips', -1000, 'tournament_entry', id);
  db.prepare('INSERT INTO entries (tournament_id, user_id, stack, rounds_left) VALUES (?,?,?,?)').run(id, a.id, 10000, 30);
  assert.throws(() => tourn.join(user('bob'), id, {}), /Free tournaments have ended/);
  tourn.retireFree();
  assert.equal(db.prepare('SELECT status FROM tournaments WHERE id=?').get(id).status, 'cancelled');
  assert.equal(bal(a).c, 10000, 'chip entry refunded');
});

test('a paid math tournament: entry taken, fee kept, winner paid', () => {
  const t = tourn.list(0).find((x) => x.game === 'math' && x.maxPlayers === 2);
  const a = user('ann', 200), b = user('ben', 200), poor = user('poor');
  assert.throws(() => tourn.join(poor, t.id, { country: 'GB' }), /Not enough tokens/);
  assert.throws(() => tourn.join(a, t.id, { country: 'IN' }), /not available in your region/);
  tourn.join(a, t.id, { country: 'GB' }); tourn.join(b, t.id, { country: 'GB' });
  assert.equal(bal(a).t, 200 - t.entryFee);
  const row = db.prepare('SELECT * FROM tournaments WHERE id=?').get(t.id);
  assert.equal(row.status, 'live');
  for (const [u, right] of [[a, 12], [b, 3]]) {
    tourn.start(u, t.id);
    const qs = Skill.mathQuestions(`${row.seed}:${u.id}`);
    tourn.submit(u, t.id, { answers: qs.slice(0, right).map((q) => q.a) });
  }
  const done = tourn.get(t.id, a.id);
  assert.equal(done.status, 'settled');
  const pool = t.entryFee * 2, prize = pool * (1 - done.feePct / 100);
  assert.equal(bal(a).t, 200 - t.entryFee + prize, 'winner takes the pool after the fee');
  assert.equal(bal(b).t, 200 - t.entryFee);
  assert.equal(db.prepare("SELECT amount FROM ledger WHERE reason='platform_fee' AND ref=?").get(String(t.id)).amount, pool - prize);
});

test('dollar entries follow the price until the first player locks the lobby', () => {
  const price = require('../server/price');
  assert.equal(price.tokensFor(50), 5000);
  const t = tourn.list(0).find((x) => x.game === 'g2048' && x.entryUsd === 5 && x.status === 'open');
  assert.equal(t.entryFee, 500); assert.equal(t.locked, false);
  const a = user('cat', 2000);
  tourn.join(a, t.id, { country: 'GB' });
  const after = tourn.get(t.id, a.id);
  assert.equal(after.entryFee, 500); assert.equal(after.locked, true);
  assert.equal(bal(a).t, 1500);
});
