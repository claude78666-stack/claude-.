'use strict';
const crypto = require('node:crypto');

const SUITS = ['S', 'H', 'D', 'C'];
// rank: 1 = Ace, 11 = J, 12 = Q, 13 = K
function makeDeck({ decks = 1, printedJokers = 0 } = {}) {
  const cards = [];
  let n = 0;
  for (let d = 0; d < decks; d++) {
    for (const suit of SUITS) {
      for (let rank = 1; rank <= 13; rank++) cards.push({ id: `c${n++}`, rank, suit });
    }
  }
  for (let j = 0; j < printedJokers; j++) cards.push({ id: `c${n++}`, rank: 0, suit: 'X', printed: true });
  return cards;
}

// Fisher–Yates with a cryptographically secure RNG so shuffles can't be predicted.
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function randomInt(max) {
  return crypto.randomInt(max);
}

module.exports = { SUITS, makeDeck, shuffle, randomInt };
