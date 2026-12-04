// Free token cups: only eligible accounts win, prizes become token payouts, chance games can't take token fees.
process.env.DB_FILE = ':memory:';
process.env.PAYOUT_AUTO_APPROVE_MAX = '2500';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const bs58 = require('bs58').default || require('bs58');
const { db } = require('../server/db');
const tourn = require('../server/tournaments');
const games = require('../server/games');
const { payoutMult, colorsOf } = require('../server/colors');

function user(name, { ageH = 48, demo = false } = {}) {
  const wallet = demo ? 'DEMO' + name : bs58.encode(crypto.randomBytes(32));
  db.prepare('INSERT INTO users (wallet, username, chips, created_at) VALUES (?,?,?,?)').run(wallet, name, 10000, Date.now() - ageH * 3600e3);
  return db.prepare('SELECT * FROM users WHERE wallet=?').get(wallet);
}

test('free cup pays tokens to eligible finishers only', () => {
  tourn.list(0);
  const t = db.prepare("SELECT * FROM tournaments WHERE kind='freeroll' AND status='live'").get();
  assert.equal(t.entry_fee, 0);
  const players = [user('old1'), user('old2'), user('newbie', { ageH: 1 }), user('demo', { demo: true }), user('quitter')];
  for (const u of players) tourn.join(u, t.id, {});
  // everyone except "quitter" plays all rounds
  for (const u of players.slice(0, 4)) {
    for (let i = 0; i < t.rounds; i++) {
      if (games.INSTANT[t.game]) games.playInstant(u, t.game, { bet: 100, pick: 'andar', tournamentId: t.id });
      else if (t.game === 'crash' || t.game === 'colors') { db.prepare('UPDATE entries SET rounds_left=0 WHERE tournament_id=? AND user_id=?').run(t.id, u.id); tourn.afterPlay(u.id, t.id); break; }
      else { db.prepare('UPDATE entries SET rounds_left=0 WHERE tournament_id=? AND user_id=?').run(t.id, u.id); tourn.afterPlay(u.id, t.id); break; }
    }
  }
  db.prepare('UPDATE tournaments SET ends_at=? WHERE id=?').run(Date.now() - 10000, t.id);
  tourn.settleDue();
  const pays = db.prepare('SELECT p.*, u.username FROM payouts p JOIN users u ON u.id=p.user_id WHERE ref=?').all(String(t.id));
  const names = pays.map((p) => p.username).sort();
  assert.deepEqual(names, ['old1', 'old2'], 'only old real-wallet finishers are paid');
  assert.ok(pays.every((p) => p.status === 'approved' || p.status === 'pending'));
  const total = pays.reduce((a, p) => a + p.amount, 0);
  assert.ok(total <= t.prize_amount);
  console.log('payouts:', pays.map((p) => `${p.username} ${p.amount} ${p.status}`).join(', '));
  const q = db.prepare('SELECT rank FROM entries WHERE tournament_id=? AND user_id=?').get(t.id, players[4].id);
  assert.equal(q.rank, 5, 'player who did not finish ranks last');
  assert.ok(db.prepare("SELECT COUNT(*) AS n FROM tournaments WHERE kind='freeroll' AND status='live'").get().n >= 3, 'a new free cup replaces it');
});

test('chance games never take token entry fees', () => {
  const t = db.prepare("SELECT * FROM tournaments WHERE kind='sitgo' AND status='open'").get();
  db.prepare("UPDATE tournaments SET currency='token' WHERE id=?").run(t.id);
  assert.throws(() => tourn.join(user('x1'), t.id, { country: 'GB' }), /only take free chips/);
});

test('color rush, jhandi munda, keno, racers pay about 97%', () => {
  let ev = 0; for (let n = 0; n < 10; n++) ev += payoutMult('green', n) / 10;
  assert.ok(Math.abs(ev - 0.97) < 0.005, 'green ' + ev);
  for (const pick of ['violet', '7', 'big', 'small']) { let e = 0; for (let n = 0; n < 10; n++) e += payoutMult(pick, n) / 10; assert.ok(Math.abs(e - 0.97) < 0.005, pick + ' ' + e); }
  assert.deepEqual(colorsOf(0), ['red', 'violet']);
  const { floatStream } = require('../server/fair');
  for (const [g, p] of [['jhandimunda', { pick: '👑' }], ['keno', { picks: [3, 9, 14, 22, 37] }], ['racers', { pick: 'taxi' }]]) {
    let ret = 0; const N = 150000;
    for (let i = 0; i < N; i++) ret += games.INSTANT[g](floatStream('s' + g, 'c', i), p).mult;
    console.log(g, ((ret / N) * 100).toFixed(2) + '%');
    assert.ok(Math.abs(ret / N - 0.97) < 0.03, g + ' ' + ret / N);
  }
});
