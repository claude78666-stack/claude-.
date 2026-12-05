// The newer house games: each must pay back about what the Games page advertises, whatever the player does.
process.env.DB_FILE = ':memory:';
const test = require('node:test');
const assert = require('node:assert');
const { INSTANT2, STEP, CATALOG2, rank5 } = require('../server/games2');
const { floatStream } = require('../server/fair');

const N = 200000;
const sim = (id, params, n = N) => { let r = 0; for (let i = 0; i < n; i++) r += INSTANT2[id](floatStream('s' + id + JSON.stringify(params), 'c', i), params).mult; return (r / n) * 100; };
const rtpOf = (id) => CATALOG2.find((g) => g.id === id).rtp;

test('instant games pay back their advertised RTP', () => {
  const cases = [
    ['baccarat', { pick: 'banker' }, 98.94], ['baccarat', { pick: 'player' }, 98.76],
    ['sicbo', { pick: 'big' }, 97.2], ['sicbo', { pick: 't10' }, 97], ['sicbo', { pick: 'triple' }, 97],
    ['zoo', { pick: 'beasts' }, 97], ['zoo', { pick: 'lion' }, 97], ['zoo', { pick: 'shark' }, 97],
    ['carroulette', { pick: 'red' }, 97], ['carroulette', { pick: 'racer' }, 97],
    ['fishing', { water: 'calm' }, 96], ['fishing', { water: 'deep' }, 96],
    ['scratch', {}, 96], ['gems', {}, 98], ['lucky777', {}, 96],
  ];
  for (const [id, p, expect] of cases) {
    const r = sim(id, p);
    console.log(`${id.padEnd(12)} ${JSON.stringify(p).padEnd(20)} simulated ${r.toFixed(2)}%  (expected ${expect}%)`);
    const tol = ['scratch', 'fishing', 'lucky777', 'carroulette', 'zoo', 'sicbo'].includes(id) && /triple|deep|shark|racer|lion|scratch|lucky/.test(id + JSON.stringify(p)) ? 6 : 1.5;
    assert.ok(Math.abs(r - expect) < tol, `${id} ${JSON.stringify(p)} RTP ${r}`);
  }
  assert.ok(Math.abs(rtpOf('baccarat') - 98.9) < 0.2);
});

test('scratch cards show exactly the result they pay', () => {
  for (let i = 0; i < 20000; i++) {
    const { mult, detail } = INSTANT2.scratch(floatStream('sc', 'c', i), {});
    const counts = detail.cells.reduce((m, s) => ((m[s] = (m[s] || 0) + 1), m), {});
    assert.equal(detail.cells.length, 9);
    const threes = Object.entries(counts).filter(([, n]) => n >= 3);
    if (mult > 0) { assert.equal(threes.length, 1); assert.equal(threes[0][0], detail.win); assert.equal(threes[0][1], 3); }
    else assert.equal(threes.length, 0);
  }
});

// run a step game with a given strategy; returns RTP %
function stepRtp(id, startParams, strategy, n = 60000) {
  let paid = 0, staked = 0;
  for (let i = 0; i < n; i++) {
    const rng = floatStream('st' + id, 'c', i);
    const st = { game: id, bet: 1, ...STEP[id].start(rng, startParams) };
    let r = {}, guard = 0;
    while (r.mult == null && r.ret == null && guard++ < 20) {
      const [action, params] = strategy(st, i);
      r = STEP[id].act(st, action, params);
      if (r.extraBet) st.bet += r.extraBet;
    }
    staked += st.bet; paid += r.ret != null ? r.ret : r.mult * st.bet;
  }
  return (paid / staked) * 100;
}

test('step games pay ~98% however you play them', () => {
  for (const level of ['easy', 'medium', 'hard', 'expert']) {
    const climb = level === 'expert' ? 2 : 5; // expert pays 3x per floor: deep climbs need far more rounds to average out
    const r = stepRtp('tower', { level }, (st, i) => (st.picks.length >= 1 + (i % climb) ? ['cashout'] : ['pick', { col: (i + st.picks.length) % 2 }]), 150000);
    console.log(`tower ${level.padEnd(7)} ${r.toFixed(2)}%`); assert.ok(Math.abs(r - 98) < 2.5, 'tower ' + level + ' ' + r);
  }
  const pen = stepRtp('penalty', {}, (st, i) => (st.kicks.length >= 1 + (i % 5) ? ['cashout'] : ['shoot', { zone: i % 5 }]));
  console.log(`penalty        ${pen.toFixed(2)}%`); assert.ok(Math.abs(pen - 98) < 2.5);
  const shots = ['bunt', 'liner', 'fences'];
  const cr = stepRtp('homerun', {}, (st, i) => (st.balls.length >= 1 + (i % 6) ? ['cashout'] : ['shot', { shot: shots[(i + st.balls.length) % 3] }]));
  console.log(`homerun        ${cr.toFixed(2)}%`); assert.ok(Math.abs(cr - 98) < 2.5);
  // Three Card Poker with the classic strategy: play Q-6-4 or better, else fold.
  const { threeCardRank } = require('../server/games');
  const q64 = (h) => { const r = threeCardRank(h); if (r.cat > 1) return true; const v = h.map((c) => c.r).sort((a, b) => b - a); return v[0] > 12 || (v[0] === 12 && (v[1] > 6 || (v[1] === 6 && v[2] >= 4))); };
  const tc = stepRtp('threecard', {}, (st) => [q64(st.you) ? 'play' : 'fold'], 300000);
  console.log(`threecard      ${tc.toFixed(2)}%`); assert.ok(Math.abs(tc - 98) < 1.2, 'threecard ' + tc);
});

test('video poker and hold\'em return close to their tables with simple play', () => {
  // video poker: keep any paying hand or pair; otherwise keep J-Q-K-A cards
  const vp = stepRtp('videopoker', {}, (st) => {
    const r = rank5(st.hand);
    let hold;
    if (r.cat >= 1) { const counts = st.hand.reduce((m, c) => ((m[c.r] = (m[c.r] || 0) + 1), m), {}); hold = r.cat >= 4 ? [0, 1, 2, 3, 4] : st.hand.map((c, i) => (counts[c.r] > 1 ? i : -1)).filter((i) => i >= 0); }
    else hold = st.hand.map((c, i) => (c.r >= 11 ? i : -1)).filter((i) => i >= 0);
    return ['draw', { hold }];
  }, 100000);
  console.log(`videopoker     ${vp.toFixed(2)}% (simple strategy; 99.5% with perfect play)`);
  assert.ok(vp > 93 && vp < 100.5, 'video poker ' + vp);
  const he = stepRtp('holdem', {}, () => ['call'], 100000);
  console.log(`holdem (call)  ${he.toFixed(2)}% of total staked`);
  assert.ok(he > 90 && he < 100, 'holdem ' + he);
});

test('poker hand ranking', () => {
  const h = (s) => s.split(' ').map((c) => ({ r: { A: 14, K: 13, Q: 12, J: 11, T: 10 }[c[0]] || Number(c[0]), s: c[1] }));
  const order = ['AS KS QS JS TS', '9H 8H 7H 6H 5H', 'AS AH AD AC 2S', 'KS KH KD 2C 2S', 'AS 9S 7S 4S 2S', 'TS 9H 8D 7C 6S', '5S 4H 3D 2C AS', 'QS QH QD 9C 2S', 'JS JH 4D 4C 2S', 'AS AH KD 4C 2S', 'AS KH 9D 4C 2S'];
  for (let i = 0; i < order.length - 1; i++) {
    const a = rank5(h(order[i])), b = rank5(h(order[i + 1]));
    assert.ok(a.cat > b.cat || (a.cat === b.cat && a.score > b.score), order[i] + ' > ' + order[i + 1]);
  }
});

test('Lucky 7 Card, 32 Cards, Balloon and Road Cross pay what they advertise', () => {
  for (const [id, p, expect] of [['lucky7card', { pick: 'low' }, 96.9], ['lucky7card', { pick: 'seven' }, 96.9], ['lucky7card', { pick: 'red' }, 97],
    ['cards32', { pick: 'A' }, 96.3], ['cards32', { pick: 'B' }, 96.6], ['cards32', { pick: 'C' }, 96.7], ['cards32', { pick: 'D' }, 96.7]]) {
    const r = sim(id, p, 300000);
    console.log(`${id.padEnd(12)} ${JSON.stringify(p).padEnd(20)} simulated ${r.toFixed(2)}%  (expected ${expect}%)`);
    assert.ok(Math.abs(r - expect) < (p.pick === 'seven' || p.pick === 'A' ? 3 : 1.5), `${id} ${JSON.stringify(p)} RTP ${r}`);
  }
  // 32 Cards: the winner really has the highest total of everyone still in at the end.
  for (let i = 0; i < 5000; i++) {
    const { detail: d } = INSTANT2.cards32(floatStream('c32', 'c', i), { pick: 'D' });
    assert.ok(Object.values(d.totals).every((t) => t <= d.totals[d.winner]));
  }
  for (const level of ['easy', 'medium', 'hard']) {
    const r = stepRtp('balloon', { level }, (st, i) => (st.pumps >= 1 + (i % 6) ? ['cashout'] : ['pump']), 150000);
    console.log(`balloon ${level.padEnd(9)} ${r.toFixed(2)}%`); assert.ok(Math.abs(r - 97) < 2.5, 'balloon ' + level + ' ' + r);
  }
  for (const level of ['easy', 'medium', 'hard', 'daredevil']) {
    const deep = level === 'daredevil' ? 3 : 6;
    const r = stepRtp('roadcross', { level }, (st, i) => (st.lane >= 1 + (i % deep) ? ['cashout'] : ['hop']), 150000);
    console.log(`roadcross ${level.padEnd(9)} ${r.toFixed(2)}%`); assert.ok(Math.abs(r - 97) < 2.5, 'road ' + level + ' ' + r);
  }
  // Going all the way pays the top multiplier automatically.
  const st = { ...STEP.balloon.start(() => 0, { level: 'easy' }) }; // rng 0 never pops
  let r = {}; for (let k = 0; k < 20 && r.mult == null; k++) r = STEP.balloon.act(st, 'pump');
  assert.equal(st.pumps, 20); assert.equal(r.mult, 7.97);
});

test('Craps, Chuck-a-Luck, Bull Bull and Fan Tan pay what they say', () => {
  for (const [id, p, expect] of [['craps', { pick: 'pass' }, 98.6], ['craps', { pick: 'dontpass' }, 98.6], ['craps', { pick: 'field' }, 97.2], ['chuckaluck', { pick: 4 }, 97.2],
    ['bullbull', { pick: 'player' }, 97], ['bullbull', { pick: 'banker' }, 97],
    ['fantan', { pick: 'n3' }, 97], ['fantan', { pick: 'odd' }, 97], ['fantan', { pick: 'big' }, 97]]) {
    const r = sim(id, p, 200000);
    console.log(`${id.padEnd(12)} ${JSON.stringify(p).padEnd(16)} simulated ${r.toFixed(2)}%`);
    assert.ok(Math.abs(r - expect) < 1.6, `${id} ${JSON.stringify(p)} RTP ${r}`);
  }
  const { bullOf } = require('../server/games2');
  const c = (r, s = 'S') => ({ r, s });
  // 10-J-K make 30; 7 + 3 = 10 -> Bull Bull
  assert.equal(bullOf([c(10), c(11), c(13), c(7, 'H'), c(3, 'D')]).bull, 10);
  // 2-3-5 make 10; 9 + 4 = 13 -> Bull 3
  assert.equal(bullOf([c(2), c(3), c(5), c(9, 'H'), c(4, 'D')]).bull, 3);
  // no three cards make a multiple of ten
  assert.equal(bullOf([c(14), c(14, 'H'), c(14, 'D'), c(2), c(2, 'H')]).bull, 0);
  const { threeCardRank } = require('../server/games');
  const { threeCardPay } = require('../server/games2');
  assert.equal(threeCardRank([c(14, 'H'), c(2, 'C'), c(3, 'D')]).name, 'Straight');
  assert.ok(threeCardRank([c(14, 'H'), c(2, 'C'), c(3, 'D')]).score < threeCardRank([c(4, 'H'), c(2, 'C'), c(3, 'D')]).score, 'A-2-3 is the lowest straight');
  // dealer J-high doesn't qualify: Ante 1:1, Play back (3 Antes returned), plus 1 for the straight bonus
  assert.deepEqual(threeCardPay([c(4, 'H'), c(5, 'C'), c(6, 'D')], [c(11, 'H'), c(9, 'C'), c(2, 'D')]), { ret: 4, qualifies: false, bonus: 1, outcome: 'noqualify' });
  assert.equal(threeCardPay([c(2, 'H'), c(5, 'C'), c(9, 'D')], [c(12, 'H'), c(9, 'C'), c(3, 'D')]).outcome, 'lose');
});
