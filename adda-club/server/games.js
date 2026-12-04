// House games played with FREE CHIPS ONLY. Chips can't be bought with the token
// and can't be cashed out, which is what keeps these "social games" and not gambling.
// Every game pays back 94–99% on average, shown to players as RTP.
const { db, tx, adjust, balanceOf } = require('./db');
const T = () => require('./tournaments'); // lazy: tournaments.js also requires this file
const { nextRound, shuffle } = require('./fair');
const G2 = require('./games2'); // more YONO-style games

const MAX_BET = 1_000_000;
const round2 = (x) => Math.floor(x * 100) / 100;
const cardOf = (i) => ({ r: (i % 13) + 2, s: 'SHDC'[Math.floor(i / 13) % 4] }); // r: 2..14 (14 = A)

// ---------- tables scaled to a target RTP ----------
function binom(n, k) { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; }
const PLINKO_ROWS = 12;
const PLINKO_SHAPES = {
  low: [10, 3, 1.6, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 1.6, 3, 10],
  medium: [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33],
  high: [170, 24, 8.1, 2, 0.7, 0.2, 0.2, 0.2, 0.7, 2, 8.1, 24, 170],
};
const PLINKO = {};
for (const [k, shape] of Object.entries(PLINKO_SHAPES)) {
  const ev = shape.reduce((s, m, i) => s + m * binom(PLINKO_ROWS, i) / 2 ** PLINKO_ROWS, 0);
  PLINKO[k] = shape.map((m) => round2((m * 0.99) / ev));
}
const WHEEL_SHAPE = [0, 1.5, 0, 2, 0, 1.5, 0, 3, 0, 1.5, 0, 2, 0, 1.5, 0, 5, 0, 1.5, 0, 2];
const WHEEL = (() => { const ev = WHEEL_SHAPE.reduce((a, b) => a + b, 0) / WHEEL_SHAPE.length; return WHEEL_SHAPE.map((m) => round2((m * 0.98) / ev)); })();

const SLOT_SYMBOLS = [
  { s: '🍒', w: 6, base: 5 }, { s: '🍋', w: 5, base: 8 }, { s: '🔔', w: 4, base: 15 },
  { s: '⭐', w: 3, base: 30 }, { s: '💎', w: 2, base: 80 }, { s: '7️⃣', w: 1, base: 300 },
];
const SLOT_TOTAL_W = SLOT_SYMBOLS.reduce((a, b) => a + b.w, 0);
const SLOTS = (() => {
  // 3 of a kind pays the table; exactly two cherries pays a small consolation.
  let ev = 0;
  for (const x of SLOT_SYMBOLS) ev += (x.w / SLOT_TOTAL_W) ** 3 * x.base;
  const pc = SLOT_SYMBOLS[0].w / SLOT_TOTAL_W;
  const twoCherry = 3 * pc * pc * (1 - pc);
  const cherry2Base = 1.5;
  ev += twoCherry * cherry2Base;
  const k = 0.96 / ev;
  return { pay: Object.fromEntries(SLOT_SYMBOLS.map((x) => [x.s, round2(x.base * k)])), cherry2: round2(cherry2Base * k) };
})();
function slotReel(rng) { let t = rng() * SLOT_TOTAL_W; for (const x of SLOT_SYMBOLS) { if ((t -= x.w) < 0) return x.s; } return SLOT_SYMBOLS[0].s; }

// Jhandi Munda: 6 dice, each with 6 symbols. Pays by how many dice show your symbol.
const JHANDI_SYMBOLS = ['♥', '♠', '♦', '♣', '👑', '🚩'];
const JHANDI = (() => {
  const shape = { 0: 0, 1: 0, 2: 2.5, 3: 6, 4: 25, 5: 150, 6: 1000 };
  let ev = 0; for (let k = 0; k <= 6; k++) ev += binom(6, k) * (1 / 6) ** k * (5 / 6) ** (6 - k) * shape[k];
  const out = {}; for (let k = 0; k <= 6; k++) out[k] = round2((shape[k] * 0.97) / ev);
  return out;
})();

// Keno: 40 numbers, 10 drawn, pick 1–10. Each paytable is scaled to 97% RTP.
const KENO = (() => {
  const hyper = (n, h) => (binom(10, h) * binom(30, n - h)) / binom(40, n);
  const tables = {};
  for (let n = 1; n <= 10; n++) {
    const min = Math.max(1, Math.ceil(n * 0.4));
    const shape = Array.from({ length: n + 1 }, (_, h) => (h < min ? 0 : 3 ** (h - min)));
    const ev = shape.reduce((a, m, h) => a + m * hyper(n, h), 0);
    tables[n] = shape.map((m) => round2((m * 0.97) / ev));
  }
  return tables;
})();

// Lucky Racers: 8 racers with different odds; each pays 0.97 / chance.
const RACERS = [
  { id: 'red', icon: '🏎️', p: 0.25 }, { id: 'blue', icon: '🚙', p: 0.25 }, { id: 'taxi', icon: '🚕', p: 0.2 }, { id: 'truck', icon: '🛻', p: 0.15 },
  { id: 'police', icon: '🚓', p: 0.08 }, { id: 'bike', icon: '🏍️', p: 0.04 }, { id: 'rocket', icon: '🚀', p: 0.02 }, { id: 'ufo', icon: '🛸', p: 0.01 },
].map((r) => ({ ...r, mult: round2(0.97 / r.p) }));

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

// ---------- Teen Patti hand ranking ----------
function teenPattiRank(cards) {
  const v = cards.map((c) => c.r).sort((a, b) => b - a);
  const flush = cards.every((c) => c.s === cards[0].s);
  let seqTop = 0;
  if (v[0] - 1 === v[1] && v[1] - 1 === v[2]) seqTop = v[0] === 14 ? 28 : v[0] * 2; // A-K-Q highest
  if (v[0] === 14 && v[1] === 3 && v[2] === 2) seqTop = 27;                            // A-2-3 second
  const base = (a, b, c) => a * 225 + b * 15 + c;
  if (v[0] === v[1] && v[1] === v[2]) return { cat: 6, name: 'Trail', score: 6e6 + v[0] };
  if (seqTop && flush) return { cat: 5, name: 'Pure Sequence', score: 5e6 + seqTop };
  if (seqTop) return { cat: 4, name: 'Sequence', score: 4e6 + seqTop };
  if (flush) return { cat: 3, name: 'Color', score: 3e6 + base(...v) };
  if (v[0] === v[1] || v[1] === v[2]) {
    const pair = v[1], kicker = v[0] === v[1] ? v[2] : v[0];
    return { cat: 2, name: 'Pair', score: 2e6 + pair * 15 + kicker };
  }
  return { cat: 1, name: 'High Card', score: 1e6 + base(...v) };
}

// ---------- Blackjack helpers ----------
const bjVal = (r) => (r === 14 ? 11 : r > 10 ? 10 : r);
function bjTotal(hand) {
  let t = 0, aces = 0;
  for (const c of hand) { t += bjVal(c.r); if (c.r === 14) aces++; }
  while (t > 21 && aces) { t -= 10; aces--; }
  return { total: t, soft: aces > 0 };
}

// ---------- one-shot games ----------
const INSTANT = {
  dice(rng, p) {
    const target = Math.min(98, Math.max(2, Number(p.target) || 50));
    const over = p.mode !== 'under';
    const roll = Math.floor(rng() * 10000) / 100;
    const chance = over ? 100 - target : target;
    const mult = round2(99 / chance);
    const win = over ? roll > target : roll < target;
    return { mult: win ? mult : 0, detail: { roll, target, mode: over ? 'over' : 'under', payoutMult: mult } };
  },
  coinflip(rng, p) {
    const side = rng() < 0.5 ? 'heads' : 'tails';
    return { mult: side === p.pick ? 1.98 : 0, detail: { side, pick: p.pick } };
  },
  limbo(rng, p) {
    const target = Math.max(1.01, Math.min(1e6, Number(p.target) || 2));
    const result = Math.max(1, round2(0.99 / Math.max(rng(), 1e-9)));
    return { mult: result >= target ? round2(target) : 0, detail: { result, target } };
  },
  plinko(rng, p) {
    const risk = PLINKO[p.risk] ? p.risk : 'medium';
    const path = []; let k = 0;
    for (let i = 0; i < PLINKO_ROWS; i++) { const r = rng() < 0.5 ? 0 : 1; path.push(r); k += r; }
    return { mult: PLINKO[risk][k], detail: { path, bucket: k, risk, table: PLINKO[risk] } };
  },
  wheel(rng) {
    const i = Math.floor(rng() * WHEEL.length);
    return { mult: WHEEL[i], detail: { index: i, table: WHEEL } };
  },
  slots(rng) {
    const reels = [slotReel(rng), slotReel(rng), slotReel(rng)];
    let mult = 0;
    if (reels[0] === reels[1] && reels[1] === reels[2]) mult = SLOTS.pay[reels[0]];
    else if (reels.filter((r) => r === '🍒').length === 2) mult = SLOTS.cherry2;
    return { mult, detail: { reels, paytable: SLOTS } };
  },
  sevenup(rng, p) {
    const d1 = 1 + Math.floor(rng() * 6), d2 = 1 + Math.floor(rng() * 6), sum = d1 + d2;
    const outcome = sum > 7 ? 'up' : sum < 7 ? 'down' : 'seven';
    const pays = { up: 2.32, down: 2.32, seven: 5.82 };
    return { mult: p.pick === outcome ? pays[outcome] : 0, detail: { dice: [d1, d2], sum, outcome, pick: p.pick, pays } };
  },
  dragontiger(rng, p) {
    const deck = shuffle(rng, 52);
    const d = cardOf(deck[0]), t = cardOf(deck[1]);
    const rank = (c) => (c.r === 14 ? 1 : c.r); // Ace is low in Dragon Tiger
    const outcome = rank(d) > rank(t) ? 'dragon' : rank(t) > rank(d) ? 'tiger' : 'tie';
    let mult = 0;
    if (p.pick === outcome) mult = outcome === 'tie' ? 16 : 2;
    else if (outcome === 'tie') mult = 0.5; // half back on a tie
    return { mult, detail: { dragon: d, tiger: t, outcome, pick: p.pick } };
  },
  andarbahar(rng, p) {
    const deck = shuffle(rng, 52);
    const joker = cardOf(deck[0]);
    const andar = [], bahar = [];
    let outcome = null;
    for (let i = 1; i < 52 && !outcome; i++) {
      const c = cardOf(deck[i]);
      (i % 2 === 1 ? andar : bahar).push(c);
      if (c.r === joker.r) outcome = i % 2 === 1 ? 'andar' : 'bahar';
    }
    const pays = { andar: 1.9, bahar: 2 };
    return { mult: p.pick === outcome ? pays[outcome] : 0, detail: { joker, andar, bahar, outcome, pick: p.pick, pays } };
  },
  teenpatti(rng) {
    const deck = shuffle(rng, 52);
    const player = [0, 2, 4].map((i) => cardOf(deck[i]));
    const dealer = [1, 3, 5].map((i) => cardOf(deck[i]));
    const pr = teenPattiRank(player), dr = teenPattiRank(dealer);
    const outcome = pr.score > dr.score ? 'win' : pr.score < dr.score ? 'lose' : 'tie';
    return { mult: outcome === 'win' ? 1.96 : outcome === 'tie' ? 1 : 0, detail: { player, dealer, playerHand: pr.name, dealerHand: dr.name, outcome } };
  },
  jhandimunda(rng, p) {
    const pick = JHANDI_SYMBOLS.includes(p.pick) ? p.pick : JHANDI_SYMBOLS[0];
    const dice = Array.from({ length: 6 }, () => JHANDI_SYMBOLS[Math.floor(rng() * 6)]);
    const hits = dice.filter((d) => d === pick).length;
    return { mult: JHANDI[hits], detail: { dice, pick, hits, table: JHANDI } };
  },
  keno(rng, p) {
    const picks = [...new Set((Array.isArray(p.picks) ? p.picks : []).map(Number).filter((n) => n >= 1 && n <= 40))].slice(0, 10);
    if (!picks.length) throw Object.assign(new Error('Pick 1 to 10 numbers'), { status: 400 });
    const drawn = shuffle(rng, 40).slice(0, 10).map((i) => i + 1);
    const hits = picks.filter((n) => drawn.includes(n));
    return { mult: KENO[picks.length][hits.length], detail: { picks, drawn, hits, table: KENO[picks.length] } };
  },
  racers(rng, p) {
    let t = rng(), winner = RACERS[RACERS.length - 1];
    for (const r of RACERS) { if ((t -= r.p) < 0) { winner = r; break; } }
    return { mult: p.pick === winner.id ? winner.mult : 0, detail: { winner: winner.id, pick: p.pick } };
  },
  roulette(rng, p) {
    const n = Math.floor(rng() * 37);
    const bets = Array.isArray(p.bets) ? p.bets.slice(0, 50) : [];
    let ret = 0;
    for (const b of bets) {
      const a = Math.max(0, Math.floor(Number(b.amount) || 0)); const v = Number(b.value);
      let w = 0;
      if (b.type === 'straight' && v === n) w = 36;
      else if (n !== 0) {
        if (b.type === 'red' && RED.has(n)) w = 2;
        if (b.type === 'black' && !RED.has(n)) w = 2;
        if (b.type === 'odd' && n % 2 === 1) w = 2;
        if (b.type === 'even' && n % 2 === 0) w = 2;
        if (b.type === 'low' && n <= 18) w = 2;
        if (b.type === 'high' && n >= 19) w = 2;
        if (b.type === 'dozen' && Math.ceil(n / 12) === v) w = 3;
        if (b.type === 'column' && ((n - 1) % 3) + 1 === v) w = 3;
      }
      ret += a * w;
    }
    return { ret, detail: { number: n, color: n === 0 ? 'green' : RED.has(n) ? 'red' : 'black' } };
  },
};

function betAmount(user, raw) {
  const bet = Math.floor(Number(raw));
  if (!Number.isFinite(bet) || bet < 1) throw Object.assign(new Error('Bet must be at least 1 chip'), { status: 400 });
  if (bet > MAX_BET) throw Object.assign(new Error(`Max bet is ${MAX_BET} chips`), { status: 400 });
  return bet;
}
function record(userId, game, bet, payout, detail, proof) {
  db.prepare('INSERT INTO plays (user_id, game, bet, payout, detail, server_seed_hash, client_seed, nonce, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(userId, game, bet, payout, JSON.stringify(detail), proof.serverSeedHash, proof.clientSeed, proof.nonce, Date.now());
}

function playInstant(user, game, params = {}) {
  const fn = INSTANT[game];
  if (!fn) throw Object.assign(new Error('Unknown game'), { status: 404 });
  return tx(() => {
    let bet;
    if (game === 'roulette') {
      bet = (Array.isArray(params.bets) ? params.bets : []).reduce((s, b) => s + Math.max(0, Math.floor(Number(b.amount) || 0)), 0);
      betAmount(user, bet);
    } else bet = betAmount(user, params.bet);
    const cur = params.tournamentId ? T().useRound(user, Number(params.tournamentId), game, bet) : 'chips';
    adjust(user.id, cur, -bet, 'bet:' + game);
    const { rng, proof } = nextRound(user.id);
    const out = fn(rng, params);
    let payout = out.ret != null ? out.ret : Math.floor(bet * out.mult + 1e-9);
    if (cur !== 'chips') payout = Math.min(payout, bet * CUP_MAX_MULT); // cups: backstop against any freak or exploited round
    const balance = payout > 0 ? adjust(user.id, cur, payout, 'win:' + game) : balanceOf(user.id, cur);
    if (cur === 'chips') record(user.id, game, bet, payout, out.detail, proof);
    const tournament = cur !== 'chips' ? T().afterPlay(user.id, Number(params.tournamentId)) : undefined;
    return { game, bet, payout, profit: payout - bet, detail: out.detail, proof, balance, currency: cur, tournament };
  });
}

// ---------- multi-step games (Mines, Blackjack) ----------
const live = new Map(); // `${userId}:${game}` -> state

function minesMult(mines, revealed) {
  let m = 0.99;
  for (let i = 0; i < revealed; i++) m *= (25 - i) / (25 - mines - i);
  return round2(m);
}

function stepGame(user, game, action, params = {}) {
  const tid = params.tournamentId ? Number(params.tournamentId) : null;
  const key = `${user.id}:${game}:${tid || 'chips'}`;
  return tx(() => {
    let st = live.get(key);
    if (action === 'start') {
      if (st) throw Object.assign(new Error('Finish your current round first'), { status: 400 });
      const bet = betAmount(user, params.bet);
      const cur = tid ? T().useRound(user, tid, game, bet) : 'chips';
      adjust(user.id, cur, -bet, 'bet:' + game);
      const { rng, proof } = nextRound(user.id);
      if (game === 'mines') {
        const mines = Math.min(24, Math.max(1, Math.floor(Number(params.mines) || 3)));
        st = { game, bet, proof, mines, bombs: shuffle(rng, 25).slice(0, mines), revealed: [] };
      } else if (game === 'hilo') {
        st = { game, bet, proof, rng, cards: [cardOf(Math.floor(rng() * 52))], mult: 1, guesses: [] };
      } else if (game === 'blackjack') {
        const deck = shuffle(rng, 52 * 6).map(cardOf);
        st = { game, bet, proof, deck, player: [deck.pop(), deck.pop()], dealer: [deck.pop(), deck.pop()], doubled: false };
        st.currency = cur; st.tid = tid;
        const p = bjTotal(st.player).total, d = bjTotal(st.dealer).total;
        if (p === 21 || d === 21) return finish(user, key, st, p === 21 && d === 21 ? 1 : p === 21 ? 2.5 : 0);
      } else if (G2.STEP[game]) {
        st = { game, bet, proof, ...G2.STEP[game].start(rng, params) };
      } else throw Object.assign(new Error('Unknown game'), { status: 404 });
      st.currency = cur; st.tid = tid;
      live.set(key, st);
      return view(st, user);
    }
    if (!st) throw Object.assign(new Error('No round in progress'), { status: 400 });

    if (game === 'mines') {
      if (action === 'reveal') {
        const tile = Math.floor(Number(params.tile));
        if (!(tile >= 0 && tile < 25) || st.revealed.includes(tile)) throw Object.assign(new Error('Pick another tile'), { status: 400 });
        if (st.bombs.includes(tile)) { st.hit = tile; return finish(user, key, st, 0); }
        st.revealed.push(tile);
        if (st.revealed.length === 25 - st.mines) return finish(user, key, st, minesMult(st.mines, st.revealed.length));
        return view(st, user);
      }
      if (action === 'cashout') {
        if (!st.revealed.length) throw Object.assign(new Error('Reveal at least one tile'), { status: 400 });
        return finish(user, key, st, minesMult(st.mines, st.revealed.length));
      }
    }
    if (game === 'hilo') {
      const cur = st.cards[st.cards.length - 1];
      if (action === 'skip') { st.cards.push(cardOf(Math.floor(st.rng() * 52))); st.guesses.push('skip'); return view(st, user); }
      if (action === 'higher' || action === 'lower') {
        const p = hiloChance(cur.r, action);
        if (p <= 0 || p >= 1) throw Object.assign(new Error('Pick the other option or skip'), { status: 400 });
        const next = cardOf(Math.floor(st.rng() * 52));
        st.cards.push(next); st.guesses.push(action);
        const ok = action === 'higher' ? next.r >= cur.r : next.r <= cur.r;
        if (!ok) return finish(user, key, st, 0);
        st.mult = round2(st.mult * (0.99 / p));
        return view(st, user);
      }
      if (action === 'cashout') {
        if (st.mult <= 1) throw Object.assign(new Error('Make at least one correct guess'), { status: 400 });
        return finish(user, key, st, st.mult);
      }
    }
    if (game === 'blackjack') {
      if (action === 'hit') {
        st.player.push(st.deck.pop());
        if (bjTotal(st.player).total > 21) return finish(user, key, st, 0);
        return view(st, user);
      }
      if (action === 'double') {
        if (st.player.length !== 2) throw Object.assign(new Error('Double only on your first two cards'), { status: 400 });
        adjust(user.id, st.currency, -st.bet, 'bet:blackjack:double');
        st.bet *= 2; st.doubled = true;
        st.player.push(st.deck.pop());
        if (bjTotal(st.player).total > 21) return finish(user, key, st, 0);
        action = 'stand';
      }
      if (action === 'stand') {
        while (bjTotal(st.dealer).total < 17) st.dealer.push(st.deck.pop());
        const p = bjTotal(st.player).total, d = bjTotal(st.dealer).total;
        return finish(user, key, st, d > 21 || p > d ? 2 : p === d ? 1 : 0);
      }
    }
    if (G2.STEP[game]) {
      const r = G2.STEP[game].act(st, action, params);
      if (r.extraBet) { adjust(user.id, st.currency, -r.extraBet, 'bet:' + game + ':' + action); st.bet += r.extraBet; }
      if (r.ret != null) return finish(user, key, st, st.bet ? r.ret / st.bet : 0);
      if (r.mult != null) return finish(user, key, st, r.mult);
      return view(st, user);
    }
    throw Object.assign(new Error('Unknown action'), { status: 400 });
  });
}

// Chance the next card (2..A, drawn with replacement) is higher-or-same / lower-or-same.
function hiloChance(r, dir) { return dir === 'higher' ? (15 - r) / 13 : (r - 1) / 13; }

function view(st, user, done) {
  const balance = balanceOf(user.id, st.currency);
  if (G2.STEP[st.game]) return { game: st.game, done: !!done, bet: st.bet, payout: st.payout, proof: st.proof, balance, tournament: st.tstate, ...G2.STEP[st.game].view(st, done) };
  if (st.game === 'hilo') {
    const c = st.cards[st.cards.length - 1];
    return { game: 'hilo', done: !!done, bet: st.bet, cards: st.cards.slice(-12), guesses: st.guesses.slice(-11), mult: st.mult,
      higher: { chance: hiloChance(c.r, 'higher'), mult: round2(st.mult * 0.99 / hiloChance(c.r, 'higher')) },
      lower: { chance: hiloChance(c.r, 'lower'), mult: round2(st.mult * 0.99 / Math.max(1e-9, hiloChance(c.r, 'lower'))) },
      payout: st.payout, proof: st.proof, balance, tournament: st.tstate };
  }
  if (st.game === 'mines') {
    return { game: 'mines', done: !!done, bet: st.bet, mines: st.mines, revealed: st.revealed,
      nextMult: minesMult(st.mines, st.revealed.length + 1), currentMult: minesMult(st.mines, st.revealed.length),
      bombs: done ? st.bombs : undefined, hit: st.hit, payout: st.payout, proof: st.proof, balance, tournament: st.tstate };
  }
  return { game: 'blackjack', done: !!done, bet: st.bet, player: st.player, playerTotal: bjTotal(st.player).total,
    dealer: done ? st.dealer : [st.dealer[0]], dealerTotal: done ? bjTotal(st.dealer).total : bjVal(st.dealer[0].r),
    payout: st.payout, proof: st.proof, balance, tournament: st.tstate };
}

function finish(user, key, st, mult) {
  live.delete(key);
  st.payout = Math.floor(st.bet * (st.currency === 'chips' ? mult : Math.min(mult, CUP_MAX_MULT)) + 1e-9);
  if (st.payout > 0) adjust(user.id, st.currency, st.payout, 'win:' + st.game);
  const detail = G2.STEP[st.game] ? G2.STEP[st.game].detail(st) : st.game === 'mines' ? { mines: st.mines, bombs: st.bombs, revealed: st.revealed }
    : st.game === 'hilo' ? { cards: st.cards, guesses: st.guesses } : { player: st.player, dealer: st.dealer, doubled: st.doubled };
  if (st.currency === 'chips') record(user.id, st.game, st.bet, st.payout, detail, st.proof);
  else st.tstate = T().afterPlay(user.id, st.tid);
  return view(st, user, true);
}

function current(user, tid) {
  const out = {};
  for (const g of STEP_GAMES) { const st = live.get(`${user.id}:${g}:${tid || 'chips'}`); if (st) out[g] = view(st, user); }
  return out;
}
const STEP_GAMES = ['mines', 'blackjack', 'hilo', ...Object.keys(G2.STEP)];
const CUP_MAX_MULT = 1000; // in token cups no single round can pay more than 1000x its bet
function hasLive(userId, tid) { return STEP_GAMES.some((g) => live.has(`${userId}:${g}:${tid}`)); }
// Any open mines / hi-lo / blackjack round, solo or in a cup. Seeds must not be rotated (revealed) while one is open.
function hasAnyLive(userId) { const p = userId + ':'; for (const k of live.keys()) if (k.startsWith(p)) return true; return false; }

const CATALOG = [
  { id: 'crash', name: 'Rocket', rtp: 99, type: 'live', desc: 'Cash out before the rocket blows up. Everyone plays the same round.' },
  { id: 'teenpatti', name: 'Teen Patti', rtp: 98, desc: 'Your 3 cards vs the dealer. Trail beats everything.' },
  { id: 'andarbahar', name: 'Andar Bahar', rtp: 97, desc: 'Which side gets the joker\'s match first?' },
  { id: 'dragontiger', name: 'Dragon Tiger', rtp: 97, desc: 'One card each. Higher card wins.' },
  { id: 'sevenup', name: '7 Up 7 Down', rtp: 97, desc: 'Two dice: over 7, under 7, or exactly 7.' },
  { id: 'mines', name: 'Mines', rtp: 99, desc: 'Find the gems, avoid the mines, cash out any time.' },
  { id: 'blackjack', name: 'Blackjack', rtp: 99, desc: 'Get closer to 21 than the dealer.' },
  { id: 'roulette', name: 'Roulette', rtp: 97.3, desc: 'European wheel, single zero.' },
  { id: 'plinko', name: 'Plinko', rtp: 99, desc: 'Drop the ball, watch it bounce.' },
  { id: 'dice', name: 'Dice', rtp: 99, desc: 'Roll over or under your number.' },
  { id: 'limbo', name: 'Limbo', rtp: 99, desc: 'Pick a target multiplier. Will it go that high?' },
  { id: 'coinflip', name: 'Coin Flip', rtp: 99, desc: 'Heads or tails.' },
  { id: 'wheel', name: 'Lucky Wheel', rtp: 98, desc: 'Spin for up to big multipliers.' },
  { id: 'slots', name: 'Fruit Slots', rtp: 96, desc: 'Three in a row pays.' },
  { id: 'colors', name: 'Color Rush', rtp: 97, type: 'live', desc: 'Red, green or violet? A new shared round every 30 seconds.' },
  { id: 'jhandimunda', name: 'Jhandi Munda', rtp: 97, desc: 'Six dice. Pick a symbol: the more dice show it, the bigger the win.' },
  { id: 'hilo', name: 'Hi-Lo', rtp: 99, desc: 'Higher or lower? Build a streak, cash out any time.' },
  { id: 'keno', name: 'Keno', rtp: 97, desc: 'Pick up to 10 numbers; 10 of 40 are drawn.' },
  { id: 'racers', name: 'Lucky Racers', rtp: 97, desc: 'Back a racer. Long shots pay up to 97x.' },
  ...G2.CATALOG2,
];
Object.assign(INSTANT, G2.INSTANT2);

module.exports = { playInstant, stepGame, current, hasLive, hasAnyLive, CATALOG, PLINKO, WHEEL, SLOTS, JHANDI, JHANDI_SYMBOLS, KENO, RACERS, teenPattiRank, INSTANT };
