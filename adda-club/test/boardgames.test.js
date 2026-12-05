// Ludo board geometry and the Gin Rummy rules (both run in the browser, vs the computer).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '../public/boardgames.js'), 'utf8');
const G = new Function('GAME_COLORS', 'GAME_ICONS', 'window', src + '; return { ginBest, ginLayoff, ginScore, ginDeck, LUDO_TRACK, LUDO_P, LUDO_SAFE };')({}, {}, {});
const C = (s) => s.split(' ').map((x, i) => ({ id: x + i, r: { A: 1, K: 13, Q: 12, J: 11, T: 10 }[x[0]] || Number(x[0]), s: x[1] }));

test('ludo track: 52 distinct squares, each step moves to a neighboring square', () => {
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

test('gin: the meld finder leaves the least deadwood, Ace is low', () => {
  const best = (h) => G.ginBest(C(h)).deadwood;
  assert.equal(best('AH 2H 3H 5S 5D 5C 9D TD JD QD'), 0);        // run, set, 4-card run: gin
  assert.equal(best('QH KH AH 5S 5D 5C 9D TD JD 2C'), 23);       // Q-K-A is not a run: 10 + 10 + 1 + 2
});

test('gin: knocks, undercuts, gin bonus, and laying off', () => {
  assert.deepEqual(G.ginScore('knock', 4, 20), { to: 'knocker', pts: 16, undercut: false });
  assert.deepEqual(G.ginScore('knock', 8, 8), { to: 'defender', pts: 25, undercut: true });
  assert.deepEqual(G.ginScore('knock', 10, 8), { to: 'defender', pts: 27, undercut: true });
  assert.deepEqual(G.ginScore('gin', 0, 31), { to: 'knocker', pts: 56, undercut: false });
  // 6H then 7H extend a 3-4-5 run, the last 9 completes a set; the K stays.
  const lay = G.ginLayoff([C('3H 4H 5H'), C('9S 9D 9C')], C('7H 6H 9H KS'));
  assert.equal(lay.laid.length, 3);
  assert.equal(lay.deadwood, 10);
});

test('gin: a 52-card deck and the hand solver is fast', () => {
  const d = G.ginDeck();
  assert.equal(d.length, 52);
  assert.equal(new Set(d.map((c) => c.id)).size, 52);
  const t0 = Date.now();
  for (let i = 0; i < 300; i++) G.ginBest(G.ginDeck().slice(0, 11));
  assert.ok(Date.now() - t0 < 5000, 'too slow: ' + (Date.now() - t0) + 'ms');
});
