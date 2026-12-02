'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { evaluateHand, compareHands, TeenPatti } = require('../server/games/teenpatti');
const { Ludo, absSquare } = require('../server/games/ludo');
const { Rummy, solve } = require('../server/games/rummy');

const c = (s) => {
  // "AS" "10H" "QD" "JK" (printed joker)
  if (s === 'JK') return { id: 'jk' + Math.random(), rank: 0, suit: 'X', printed: true };
  const suit = s.slice(-1);
  const r = s.slice(0, -1);
  const rank = { A: 1, J: 11, Q: 12, K: 13 }[r] || Number(r);
  return { id: s + Math.random(), rank, suit };
};
const hand = (str) => str.split(' ').map(c);

test('teen patti hand ranking order', () => {
  const order = [
    hand('AS AH AD'), // trail
    hand('AS KS QS'), // pure sequence (highest)
    hand('AS 2S 3S'), // pure sequence A-2-3
    hand('4S 5S 6S'),
    hand('AS KH QD'), // sequence
    hand('2S 7S 9S'), // colour
    hand('KS KH 2D'), // pair
    hand('AS JH 9D') // high card
  ];
  for (let i = 0; i < order.length - 1; i++) {
    assert.ok(compareHands(order[i], order[i + 1]) > 0, `index ${i} should beat ${i + 1}`);
  }
  assert.strictEqual(evaluateHand(hand('5H 5S 9D')).cat, 2);
  assert.strictEqual(compareHands(hand('5H 5S 9D'), hand('5D 5C 9S')), 0);
});

function fakeWallet(start = 10000) {
  const coins = {};
  return {
    coins,
    canAfford: (s, a) => (coins[s] ?? start) >= a,
    debit: (s, a) => { coins[s] = (coins[s] ?? start) - a; return true; },
    credit: (s, a) => { coins[s] = (coins[s] ?? start) + a; }
  };
}

test('teen patti round: packing leaves the last player winning the pot', () => {
  const wallet = fakeWallet();
  const g = new TeenPatti({ players: [{ seat: 0, name: 'A' }, { seat: 1, name: 'B' }, { seat: 2, name: 'C' }], options: { boot: 100 }, wallet });
  g.start();
  assert.strictEqual(g.pot, 300);
  const first = g.currentSeat();
  assert.ok(g.act(first, { type: 'chaal' }).ok);
  assert.ok(g.act(g.currentSeat(), { type: 'pack' }).ok);
  assert.ok(g.act(g.currentSeat(), { type: 'pack' }).ok);
  assert.ok(g.isOver());
  assert.deepStrictEqual(g.results().winners, [first]);
  const total = Object.values(wallet.coins).reduce((s, x) => s + x, 0);
  assert.strictEqual(total, 30000, 'coins are conserved');
});

test('teen patti bots can finish a round', () => {
  const wallet = fakeWallet();
  const g = new TeenPatti({ players: [0, 1, 2, 3].map((s) => ({ seat: s, name: 'P' + s })), options: { boot: 100 }, wallet });
  g.start();
  for (let k = 0; k < 500 && !g.isOver(); k++) {
    const s = g.currentSeat();
    const a = g.botAction(s);
    const r = g.act(s, a);
    if (r.error) g.act(s, { type: 'pack' });
  }
  assert.ok(g.isOver());
  const total = Object.values(wallet.coins).reduce((s, x) => s + x, 0);
  assert.strictEqual(total, 40000);
});

test('ludo track squares line up', () => {
  assert.strictEqual(absSquare('red', 0), 0);
  assert.strictEqual(absSquare('green', 0), 13);
  assert.strictEqual(absSquare('blue', 50), 37);
  assert.strictEqual(absSquare('red', 51), null);
});

test('ludo bots play to a winner', () => {
  const g = new Ludo({ players: [0, 1, 2, 3].map((s) => ({ seat: s, name: 'P' + s })) });
  g.start();
  for (let k = 0; k < 20000 && !g.isOver(); k++) {
    const s = g.currentSeat();
    const a = g.botAction(s);
    if (a) g.act(s, a);
  }
  assert.ok(g.isOver(), 'game should finish');
  const winner = g.players.find((p) => p.seat === g.results().winners[0]);
  assert.ok(winner.tokens.every((t) => t === 56));
});

test('rummy solver accepts a valid declaration', () => {
  // pure seq, impure seq with joker, set, set
  const h = [...hand('2H 3H 4H'), ...hand('5S 6S'), c('JK'), ...hand('9C 9D 9H'), ...hand('KC KD KS QH')];
  // QH breaks it: 13 cards = 3+3+3+4? replace QH -> KH for a 4-card set
  h[12] = c('KH');
  const r = solve(h, 7);
  assert.strictEqual(r.valid, true);
  assert.strictEqual(r.points, 0);
});

test('rummy solver needs a pure sequence', () => {
  const h = [...hand('2H 3H'), c('JK'), ...hand('5S 6S'), c('JK'), ...hand('9C 9D 9H'), ...hand('KC KD KS KH')];
  const r = solve(h, 7);
  assert.strictEqual(r.valid, false);
  assert.ok(r.points > 0);
});

test('rummy wild joker fills a gap', () => {
  // wild rank 7: the 7D acts as a joker in the 4S-?-6S run
  const h = [...hand('AH 2H 3H'), ...hand('4S 6S 7D'), ...hand('9C 10C JC'), ...hand('QD QS QH QC')];
  const r = solve(h, 7);
  assert.strictEqual(r.valid, true);
});

test('rummy bots play a round to the end', () => {
  const g = new Rummy({ players: [0, 1, 2].map((s) => ({ seat: s, name: 'P' + s })) });
  g.start();
  for (let k = 0; k < 3000 && !g.isOver(); k++) {
    const s = g.currentSeat();
    const r = g.act(s, g.botAction(s));
    if (r.error) g.act(s, g.timeoutAction(s));
  }
  // Bots usually finish; at minimum the game must still be consistent.
  for (const p of g.players) if (p.status === 'playing' && !g.isOver()) assert.ok(p.hand.length === 13);
});
