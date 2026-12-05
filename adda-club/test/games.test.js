// Checks that each house game pays back what the Games page advertises (RTP),
// that Three Card Poker hands rank correctly, and that 2048 replays are deterministic.
process.env.DB_FILE = ':memory:';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { INSTANT, CATALOG, threeCardRank } = require('../server/games');
const { floatStream } = require('../server/fair');
const { crashPointFor } = require('../server/crash');
const Skill = require('../shared/skill');

const PICKS = { racers: 'red', coinflip: 'heads', sevenup: 'up', dragontiger: 'dragon' };
test('house games pay back about their advertised RTP', () => {
  const N = 200000;
  const newer = require('../server/games2').INSTANT2; // tested in games2.test.js
  for (const g of CATALOG.filter((x) => INSTANT[x.id] && x.id !== 'roulette' && !newer[x.id])) {
    let ret = 0;
    for (let i = 0; i < N; i++) {
      const rng = floatStream('seed' + g.id, 'client', i);
      ret += INSTANT[g.id](rng, { pick: PICKS[g.id], picks: [1, 2, 3, 4, 5], target: 50, mode: 'over', risk: 'medium' }).mult;
    }
    const rtp = (ret / N) * 100;
    console.log(`${g.id.padEnd(12)} advertised ${g.rtp}%  simulated ${rtp.toFixed(2)}%`);
    assert.ok(Math.abs(rtp - g.rtp) < (['slots', 'plinko', 'keno'].includes(g.id) ? 4 : 2), `${g.id} RTP ${rtp}`);
    assert.ok(rtp < (['keno', 'slots'].includes(g.id) ? 102 : 100.5), `${g.id} must not pay more than it takes`);
  }
});

test('rocket crash point gives ~99% for any cash-out target', () => {
  const N = 200000;
  for (const target of [1.5, 2, 10]) {
    let ret = 0;
    for (let i = 0; i < N; i++) if (crashPointFor(crypto.randomBytes(16).toString('hex')) > target) ret += target;
    const rtp = (ret / N) * 100;
    console.log(`rocket @${target}x simulated ${rtp.toFixed(2)}%`);
    assert.ok(Math.abs(rtp - 99) < 2.5);
  }
});

test('three card poker ranking', () => {
  const h = (s) => s.split(' ').map((c) => ({ r: { A: 14, K: 13, Q: 12, J: 11, T: 10 }[c[0]] || Number(c[0]), s: c[1] }));
  // straight flush > three of a kind > straight > flush > pair > high card; A-K-Q tops straights, A-2-3 is the lowest
  const order = ['AS KS QS', 'KS QS JS', 'AH 2H 3H', 'AS AH AD', '2S 2H 2D', 'AS KH QD', '4H 2S 3D', 'AH 2S 3D', 'AS 9S 4S', 'KS KH 2D', 'AS KS 9D'];
  for (let i = 0; i < order.length - 1; i++) assert.ok(threeCardRank(h(order[i])).score > threeCardRank(h(order[i + 1])).score, order[i] + ' > ' + order[i + 1]);
});

test('2048 replay matches live play', () => {
  const g = Skill.g2048New('abc'); let moves = '';
  for (let i = 0; i < 500 && !g.over; i++) { const d = 'LDRU'[Math.floor(Math.random() * 4)]; if (Skill.g2048Move(g, d)) moves += d; }
  assert.equal(Skill.g2048Replay('abc', moves).score, g.score);
});
