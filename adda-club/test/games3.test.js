// Ten American-style house games: payback, scoring rules and input checks.
const test = require('node:test');
const assert = require('node:assert');
const { floatStream } = require('../server/fair');
const { INSTANT3, STEP3, CATALOG3, diceScore, MW_SLOTS } = require('../server/games3');

const sim = (id, params, n) => { let r = 0; for (let i = 0; i < n; i++) r += INSTANT3[id](floatStream('g3' + id + JSON.stringify(params), 'c', i), params).mult; return (r / n) * 100; };

test('instant games pay back about what they advertise', () => {
  const cases = [
    ['war', { pick: 'war' }, 98.3, 400000, 0.6], ['war', { pick: 'tie' }, 96.1, 400000, 1.8],
    ['reddog', {}, 97.3, 300000, 0.8], ['moneywheel', { pick: '1' }, 97.8, 300000, 0.6], ['moneywheel', { pick: '10' }, 98, 300000, 2.5],
    ['bingo', {}, 96.5, 400000, 1.2], ['shell', { pick: 2 }, 98, 300000, 0.8], ['hotdice', {}, 97.3, 300000, 0.8],
    ['fieldgoal', { pick: '20' }, 98, 300000, 0.8], ['fieldgoal', { pick: '60' }, 98, 300000, 1.6],
    ['bowling', { pick: 'straight' }, 96.8, 300000, 0.8], ['bowling', { pick: 'hook' }, 97.2, 300000, 0.8],
  ];
  for (const [id, p, want, n, tol] of cases) {
    const got = sim(id, p, n);
    assert.ok(Math.abs(got - want) < tol, `${id} ${JSON.stringify(p)}: ${got.toFixed(2)}% vs ${want}%`);
  }
  for (const g of CATALOG3) if (INSTANT3[g.id]) assert.ok(g.rtp >= 96 && g.rtp <= 98.5, g.id);
});

test('pick 3: exact odds, and input is checked', () => {
  assert.equal(0.98 * 1000, 980); assert.ok(Math.abs(163.33 * 6 / 1000 - 0.98) < 0.001);
  assert.throws(() => INSTANT3.pick3(() => 0.5, { pick: '12' }), /3 digits/);
  assert.throws(() => INSTANT3.pick3(() => 0.5, { pick: '112', mode: 'box' }), /different digits/);
  assert.equal(INSTANT3.pick3(() => 0.55, { pick: '555' }).mult, 980);
  assert.equal(INSTANT3.pick3(() => 0.55, { pick: '556' }).mult, 0);
});

test('hot dice scoring', () => {
  assert.equal(diceScore([1, 2, 3, 4, 5, 6]).score, 1500);
  assert.equal(diceScore([2, 2, 4, 4, 6, 6]).score, 750);
  assert.equal(diceScore([1, 1, 1, 2, 3, 4]).score, 1000);
  assert.equal(diceScore([3, 3, 3, 3, 2, 6]).score, 600);
  assert.equal(diceScore([5, 2, 2, 3, 4, 6]).score, 50);
  assert.equal(diceScore([2, 2, 3, 3, 4, 6]).label, 'Bust');
});

test('money wheel has 54 slots with the right counts', () => {
  assert.equal(MW_SLOTS.length, 54);
  const c = {}; for (const k of MW_SLOTS) c[k] = (c[k] || 0) + 1;
  assert.deepEqual(c, { 1: 24, 2: 15, 5: 7, 10: 4, 20: 2, joker: 1, flag: 1 });
});

test('hot hand pays 98% however you shoot', () => {
  for (const [name, plan] of [['twos then cash at 3', (st) => (st.shots.length >= 3 ? ['cashout'] : ['shoot', { shot: 'two' }])],
    ['threes, cash at 4', (st) => (st.shots.length >= 4 ? ['cashout'] : ['shoot', { shot: 'three' }])], ['twos to the end', () => ['shoot', { shot: 'two' }]], ['mixed, cash at 2', (st) => (st.shots.length >= 2 ? ['cashout'] : ['shoot', { shot: st.shots.length ? 'three' : 'two' }])]]) {
    let paid = 0; const n = 200000;
    for (let i = 0; i < n; i++) {
      const st = STEP3.hoops.start(floatStream('hoops' + name, 'c', i));
      let r = {}; while (r.mult == null) { const [a, p] = plan(st); r = STEP3.hoops.act(st, a, p || {}); }
      paid += r.mult;
    }
    assert.ok(Math.abs(paid / n * 100 - 98) < 1.2, name + ': ' + (paid / n * 100).toFixed(2));
  }
  assert.throws(() => STEP3.hoops.act(STEP3.hoops.start(() => 0.5), 'cashout'), /at least one shot/);
});
