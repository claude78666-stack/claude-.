// Ludo board geometry and the Rummy hand checker (both run in the browser, vs the computer).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '../public/boardgames.js'), 'utf8');
const G = new Function('GAME_COLORS', 'GAME_ICONS', src + '; return { rummyBest, rummyDeck, LUDO_TRACK, LUDO_P, LUDO_SAFE };')({}, {});
const C = (s) => s.split(' ').map((x, i) => (x === 'JK' ? { id: 100 + i, pj: true } : { id: i, r: { A: 14, K: 13, Q: 12, J: 11, T: 10 }[x[0]] || Number(x[0]), s: x[1] }));

test('ludo track: 52 distinct squares, each step moves to a neighbouring square', () => {
  const t = G.LUDO_TRACK;
  assert.equal(t.length, 52);
  assert.equal(new Set(t.map(String)).size, 52);
  for (let i = 0; i < 52; i++) {
    const [a, b] = [t[i], t[(i + 1) % 52]];
    assert.ok(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) <= 2 && Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) === 1, 'step ' + i);
  }
  for (const P of G.LUDO_P) {
    assert.ok(G.LUDO_SAFE.has(P.start));
    // the square before the home column is next to its first square
    const last = t[(P.start + 50) % 52], h = P.home[0];
    assert.equal(Math.abs(last[0] - h[0]) + Math.abs(last[1] - h[1]), 1, P.name);
  }
});

test('rummy: valid hands declare, incomplete or no-pure-sequence hands do not', () => {
  const ok = (h, w) => G.rummyBest(C(h), w).valid;
  assert.equal(ok('AH 2H 3H 5S 6S 7S 9D 9C 9S KD KC JK 4H', 8), true);   // pure, pure, set, set + joker
  assert.equal(ok('QH KH AH 5S 6S JK 9D 9C 9S KD KC KS 8C', 8), true);   // wild 8 fills a set/sequence
  assert.equal(ok('AH 2H 3H 5S 6S 7S 9D 9C 9S KD KC JK 4C', 8), false);  // 4C left over
  assert.equal(ok('5H 6H JK 5S 6S JK 9D 9C 9S KD KC KS 8D', 2), false);  // no pure sequence
  assert.equal(ok('AH 2H 3H 9D 9C 9S KD KC KS 4S 4C 4D 4H', 7), false);  // only one sequence
  const r = G.rummyBest(C('5H 6H JK 5S 6S 7D 9D 9C 9S KD KC KS 8C'), 8);
  assert.ok(r.points > 0 && r.points <= 80);
});

test('rummy: a deck is 2 packs + 2 jokers and the checker is fast', () => {
  const d = G.rummyDeck();
  assert.equal(d.length, 106);
  assert.equal(new Set(d.map((c) => c.id)).size, 106);
  const t0 = Date.now();
  for (let i = 0; i < 100; i++) { const h = G.rummyDeck().slice(0, 14); for (let k = 0; k < 14; k++) G.rummyBest(h.filter((_, j) => j !== k), 2 + (i % 13)); }
  assert.ok(Date.now() - t0 < 5000, 'too slow: ' + (Date.now() - t0) + 'ms');
});
