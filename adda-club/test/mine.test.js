// Player-made chip tournaments: everyone pays the same chip entry, biggest stack wins the pot, no platform fee.
process.env.DB_FILE = ':memory:';
process.env.FREE_TOURNAMENTS = 'true'; // these cover the retired free kinds, which only run behind this switch
const test = require('node:test');
const assert = require('node:assert');
const { db } = require('../server/db');
const tourn = require('../server/tournaments');

let n = 0;
function user(name, chips = 10000) {
  db.prepare('INSERT INTO users (wallet, username, chips, created_at) VALUES (?,?,?,?)').run('W' + (++n) + name, name, chips, Date.now());
  return db.prepare('SELECT * FROM users WHERE username=?').get(name);
}
const chips = (u) => db.prepare('SELECT chips FROM users WHERE id=?').get(u.id).chips;
const body = (o = {}) => ({ title: 'Dice night', game: 'dice', entry: 1000, maxPlayers: 3, rounds: 10, window: '30m', ...o });

test('the form is checked and the host pays the same entry', () => {
  const h = user('host1');
  assert.throws(() => tourn.createMine(h, body({ game: 'nope' })), /Pick a game/);
  assert.throws(() => tourn.createMine(h, body({ title: 'x' })), /3–40/);
  assert.throws(() => tourn.createMine(h, body({ entry: 777 })), /entry/);
  assert.throws(() => tourn.createMine(h, body({ maxPlayers: 4 })), /how many players/);
  const t = tourn.createMine(h, body());
  assert.equal(t.title, 'Dice night');
  assert.equal(t.entryFee, 1000);
  assert.equal(t.feePct, 0);
  assert.ok(t.joined && t.mine);
  assert.equal(chips(h), 9000);
  assert.throws(() => tourn.leave(h, t.id), /cancel it instead/);
});

test('fills up, then the biggest stack takes the whole pot', () => {
  const [h, a, b] = [user('host2'), user('a2'), user('b2')];
  const t = tourn.createMine(h, body());
  tourn.join(a, t.id, {});
  const live = tourn.join(b, t.id, {});
  assert.equal(live.status, 'live');
  const set = (u, stack) => db.prepare('UPDATE entries SET stack=?, rounds_left=0 WHERE tournament_id=? AND user_id=?').run(stack, t.id, u.id);
  set(h, 9000); set(a, 15000); set(b, 12000);
  for (const u of [h, a, b]) tourn.afterPlay(u.id, t.id);
  tourn.settleDue();
  const r = tourn.get(t.id, a.id);
  assert.equal(r.status, 'settled');
  // 3 players: 65% / 35% of 3000, no fee
  assert.deepStrictEqual(r.players.map((p) => [p.username, p.prize]), [['a2', 1950], ['b2', 1050], ['host2', 0]]);
});

test('host can start early with 2+, prizes follow the real head count; cancel refunds everyone; invite-only needs the link', () => {
  const [h, a, c] = [user('host3'), user('a3'), user('c3')];
  const t = tourn.createMine(h, body({ maxPlayers: 10 }));
  assert.throws(() => tourn.beginMine(a, t.id), /Only the host/);
  assert.throws(() => tourn.beginMine(h, t.id), /at least one more/);
  tourn.join(a, t.id, {});
  const s = tourn.beginMine(h, t.id);
  assert.equal(s.status, 'live');
  assert.equal(s.maxPlayers, 2);
  assert.deepStrictEqual(s.split, [1]);

  const p = tourn.createMine(h, body({ inviteOnly: true }));
  const code = db.prepare('SELECT invite_code FROM tournaments WHERE id=?').get(p.id).invite_code;
  assert.ok(!tourn.list(c.id).some((x) => x.id === p.id), 'hidden from the public list');
  assert.throws(() => tourn.join(c, p.id, {}), /invite-only/);
  assert.throws(() => tourn.byInviteMine(p.id, 'nope', c.id), /not valid/);
  tourn.join(c, p.id, { code });
  const before = chips(c);
  tourn.cancelMine(h, p.id);
  assert.equal(chips(c), before + 1000, 'entry refunded');
});
