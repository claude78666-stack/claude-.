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
  const shots = ['defend', 'drive', 'loft'];
  const cr = stepRtp('cricket', {}, (st, i) => (st.balls.length >= 1 + (i % 6) ? ['cashout'] : ['shot', { shot: shots[(i + st.balls.length) % 3] }]));
  console.log(`cricket        ${cr.toFixed(2)}%`); assert.ok(Math.abs(cr - 98) < 2.5);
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
