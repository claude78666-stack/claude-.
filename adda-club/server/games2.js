// More house games. FREE CHIPS ONLY, like everything in games.js.
// Instant games return { mult, detail }. Step games keep state between actions and
// apply the house edge ONCE (mult = RTP / chance of getting there), so every way of
// playing them pays back the same RTP on average.
const { shuffle } = require('./fair');

const round2 = (x) => Math.floor(x * 100) / 100;
const cardOf = (i) => ({ r: (i % 13) + 2, s: 'SHDC'[Math.floor(i / 13) % 4] }); // r: 2..14 (14 = A)
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const pickWeighted = (rng, items, wKey = 'p') => { const tot = items.reduce((a, x) => a + x[wKey], 0); let t = rng() * tot; for (const x of items) if ((t -= x[wKey]) < 0) return x; return items[items.length - 1]; };
const scaleTo = (rtp, items, multKey = 'm', pKey = 'p') => {
  const tot = items.reduce((a, x) => a + x[pKey], 0);
  const ev = items.reduce((a, x) => a + (x[pKey] / tot) * x[multKey], 0);
  return items.map((x) => ({ ...x, [multKey]: round2((x[multKey] * rtp) / ev) }));
};

// ---------- Baccarat (8 decks, standard third-card rules) ----------
const bacVal = (c) => (c.r >= 10 && c.r <= 13 ? 0 : c.r === 14 ? 1 : c.r);
const bacTotal = (h) => h.reduce((a, c) => a + bacVal(c), 0) % 10;
function baccarat(rng, p) {
  const pick = ['player', 'banker', 'tie'].includes(p.pick) ? p.pick : 'player';
  const shoe = shuffle(rng, 52 * 8).slice(0, 6).map(cardOf);
  const player = [shoe[0], shoe[2]], banker = [shoe[1], shoe[3]];
  let next = 4;
  let pt = bacTotal(player), bt = bacTotal(banker);
  if (pt < 8 && bt < 8) {
    let p3 = null;
    if (pt <= 5) { p3 = shoe[next++]; player.push(p3); }
    const v = p3 ? bacVal(p3) : null;
    const bankerDraws = p3 == null ? bt <= 5
      : bt <= 2 || (bt === 3 && v !== 8) || (bt === 4 && v >= 2 && v <= 7) || (bt === 5 && v >= 4 && v <= 7) || (bt === 6 && (v === 6 || v === 7));
    if (bankerDraws) banker.push(shoe[next++]);
    pt = bacTotal(player); bt = bacTotal(banker);
  }
  const outcome = pt > bt ? 'player' : bt > pt ? 'banker' : 'tie';
  const pays = { player: 2, banker: 1.95, tie: 9 };
  let mult = 0;
  if (pick === outcome) mult = pays[pick];
  else if (outcome === 'tie') mult = 1; // Player/Banker bets push on a tie
  return { mult, detail: { player, banker, playerTotal: pt, bankerTotal: bt, outcome, pick, pays } };
}

// ---------- Sic Bo (3 dice) ----------
const SICBO_TOTALS = (() => {
  const c = {}; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let d = 1; d <= 6; d++) c[a + b + d] = (c[a + b + d] || 0) + 1;
  const out = {}; for (let t = 4; t <= 17; t++) out[t] = round2(0.97 / (c[t] / 216)); return out;
})();
const SICBO = { big: 2, small: 2, odd: 2, even: 2, triple: round2(0.97 / (6 / 216)), totals: SICBO_TOTALS };
function sicbo(rng, p) {
  const dice = [0, 0, 0].map(() => 1 + Math.floor(rng() * 6));
  const sum = dice[0] + dice[1] + dice[2], triple = dice[0] === dice[1] && dice[1] === dice[2];
  const pick = String(p.pick || 'big');
  let mult = 0;
  if (pick === 'big') mult = !triple && sum >= 11 ? 2 : 0;
  else if (pick === 'small') mult = !triple && sum <= 10 ? 2 : 0;
  else if (pick === 'odd') mult = !triple && sum % 2 === 1 ? 2 : 0;
  else if (pick === 'even') mult = !triple && sum % 2 === 0 ? 2 : 0;
  else if (pick === 'triple') mult = triple ? SICBO.triple : 0;
  else if (/^t\d+$/.test(pick) && SICBO_TOTALS[pick.slice(1)]) mult = sum === Number(pick.slice(1)) ? SICBO_TOTALS[sum] : 0;
  else throw bad('Pick a bet');
  return { mult, detail: { dice, sum, triple, pick } };
}

// ---------- Zoo Roulette (beasts vs birds, golden shark) ----------
const ZOO = [
  { id: 'lion', icon: '🦁', group: 'beasts', p: 0.04 }, { id: 'panda', icon: '🐼', group: 'beasts', p: 0.07 },
  { id: 'monkey', icon: '🐒', group: 'beasts', p: 0.11 }, { id: 'rabbit', icon: '🐰', group: 'beasts', p: 0.27 },
  { id: 'eagle', icon: '🦅', group: 'birds', p: 0.04 }, { id: 'peacock', icon: '🦚', group: 'birds', p: 0.07 },
  { id: 'pigeon', icon: '🕊️', group: 'birds', p: 0.11 }, { id: 'swallow', icon: '🐦', group: 'birds', p: 0.27 },
  { id: 'shark', icon: '🦈', group: 'gold', p: 0.02 },
].map((a) => ({ ...a, mult: round2(0.97 / a.p) }));
const ZOO_GROUP = round2(0.97 / 0.49);
function zoo(rng, p) {
  const hit = pickWeighted(rng, ZOO);
  const pick = String(p.pick || 'beasts');
  let mult = 0;
  if (pick === 'beasts' || pick === 'birds') mult = hit.group === pick ? ZOO_GROUP : 0;
  else { const a = ZOO.find((x) => x.id === pick); if (!a) throw bad('Pick an animal'); mult = hit.id === pick ? a.mult : 0; }
  return { mult, detail: { hit: hit.id, icon: hit.icon, group: hit.group, pick } };
}

// ---------- Car Roulette (4 cars at 5x, 2 at 10x, 2 at 65x) ----------
const CARS = [
  { id: 'red', icon: '🚗', m: 5 }, { id: 'blue', icon: '🚙', m: 5 }, { id: 'taxi', icon: '🚕', m: 5 }, { id: 'van', icon: '🚐', m: 5 },
  { id: 'pickup', icon: '🛻', m: 10 }, { id: 'police', icon: '🚓', m: 10 }, { id: 'racer', icon: '🏎️', m: 65 }, { id: 'superbike', icon: '🏍️', m: 65 },
].map((c) => ({ ...c, p: 0.97 / c.m }));
function carroulette(rng, p) {
  const hit = pickWeighted(rng, CARS);
  const car = CARS.find((c) => c.id === p.pick);
  if (!car) throw bad('Pick a car');
  return { mult: hit.id === car.id ? car.m : 0, detail: { hit: hit.id, icon: hit.icon, pick: car.id } };
}

// ---------- Lucky Fishing: cast and see what bites ----------
const FISH = {
  calm: scaleTo(0.96, [
    { icon: '🥾', name: 'Old boot', m: 0, p: 30 }, { icon: '🦐', name: 'Shrimp', m: 0.5, p: 20 }, { icon: '🐟', name: 'Fish', m: 1.2, p: 30 },
    { icon: '🐠', name: 'Tropical fish', m: 2, p: 15 }, { icon: '🐡', name: 'Puffer', m: 5, p: 5 }]),
  deep: scaleTo(0.96, [
    { icon: '🥾', name: 'Old boot', m: 0, p: 58 }, { icon: '🦐', name: 'Shrimp', m: 0.5, p: 15 }, { icon: '🐠', name: 'Tropical fish', m: 2, p: 16 },
    { icon: '🦑', name: 'Squid', m: 6, p: 8 }, { icon: '🐙', name: 'Octopus', m: 20, p: 2.5 }, { icon: '🦈', name: 'Shark', m: 80, p: 0.45 }, { icon: '🐋', name: 'Golden whale', m: 500, p: 0.05 }]),
};
function fishing(rng, p) {
  const water = FISH[p.water] ? p.water : 'calm';
  const f = pickWeighted(rng, FISH[water]);
  return { mult: f.m, detail: { water, catch: { icon: f.icon, name: f.name, mult: f.m }, spot: Math.floor(rng() * 5) } };
}

// ---------- Scratch Card: match 3 symbols to win that prize ----------
const SCRATCH = scaleTo(0.96, [
  { s: '💎', m: 1000, p: 0.0001 }, { s: '👑', m: 100, p: 0.001 }, { s: '💰', m: 20, p: 0.008 }, { s: '⭐', m: 5, p: 0.04 },
  { s: '🍀', m: 2, p: 0.12 }, { s: '🍒', m: 1, p: 0.15 }, { s: '', m: 0, p: 0.6809 }]);
function scratch(rng) {
  const prize = pickWeighted(rng, SCRATCH);
  const symbols = SCRATCH.filter((x) => x.s).map((x) => x.s);
  // build a card that shows exactly this result: the winning symbol 3 times, every other symbol at most twice
  const cells = [];
  if (prize.s) cells.push(prize.s, prize.s, prize.s);
  const pool = symbols.filter((s) => s !== prize.s).flatMap((s) => [s, s]);
  const order = shuffle(rng, pool.length);
  for (const i of order) { if (cells.length >= 9) break; cells.push(pool[i]); }
  const mix = shuffle(rng, 9).map((i) => cells[i]);
  return { mult: prize.m, detail: { cells: mix, win: prize.s || null, prize: prize.m, table: SCRATCH.filter((x) => x.s).map((x) => [x.s, x.m]) } };
}

// ---------- Gem Match: 5 gems, pays by pattern ----------
const GEMS = ['💎', '🔷', '🟢', '🔶', '🟣', '❤️', '🟡'];
const GEM_PAYS = (() => {
  const shape = { five: 50, four: 5, full: 4, three: 3, twopair: 2, pair: 0.1, none: 0 };
  const count = { none: 2520, pair: 8400, twopair: 3150, three: 2100, full: 420, four: 210, five: 7 }; // of 7^5 = 16807
  const ev = Object.keys(shape).reduce((a, k) => a + (shape[k] * count[k]) / 16807, 0);
  return Object.fromEntries(Object.keys(shape).map((k) => [k, round2((shape[k] * 0.98) / ev)]));
})();
function gemPattern(g) {
  const c = Object.values(g.reduce((m, x) => ((m[x] = (m[x] || 0) + 1), m), {})).sort((a, b) => b - a).join('');
  return { 5: 'five', 41: 'four', 32: 'full', 311: 'three', 221: 'twopair', 2111: 'pair', 11111: 'none' }[c];
}
function gems(rng) {
  const g = [0, 0, 0, 0, 0].map(() => GEMS[Math.floor(rng() * 7)]);
  const pattern = gemPattern(g);
  return { mult: GEM_PAYS[pattern], detail: { gems: g, pattern, table: GEM_PAYS } };
}

// ---------- Lucky 777: classic 3-reel ----------
const L7 = [{ s: '7️⃣', w: 1, base: 400 }, { s: '💰', w: 2, base: 80 }, { s: '🔔', w: 3, base: 30 }, { s: '🍀', w: 4, base: 15 }, { s: '🍉', w: 5, base: 8 }, { s: '🍋', w: 6, base: 5 }];
const L7_TOTAL = L7.reduce((a, x) => a + x.w, 0);
const LUCKY7 = (() => {
  const p7 = 1 / L7_TOTAL;
  let ev = L7.reduce((a, x) => a + (x.w / L7_TOTAL) ** 3 * x.base, 0);
  const two7 = 3 * p7 * p7 * (1 - p7), one7 = 3 * p7 * (1 - p7) ** 2;
  ev += two7 * 10 + one7 * 1;
  const k = 0.96 / ev;
  return { pay: Object.fromEntries(L7.map((x) => [x.s, round2(x.base * k)])), two7: round2(10 * k), one7: round2(1 * k) };
})();
function lucky777(rng) {
  const reel = () => { let t = rng() * L7_TOTAL; for (const x of L7) if ((t -= x.w) < 0) return x.s; return L7[L7.length - 1].s; };
  const reels = [reel(), reel(), reel()];
  const sevens = reels.filter((r) => r === '7️⃣').length;
  let mult = 0;
  if (reels[0] === reels[1] && reels[1] === reels[2]) mult = LUCKY7.pay[reels[0]];
  else if (sevens === 2) mult = LUCKY7.two7;
  else if (sevens === 1) mult = LUCKY7.one7;
  return { mult, detail: { reels, paytable: LUCKY7 } };
}

// ---------- poker hand ranking (video poker, hold'em) ----------
const HAND_NAMES = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush', 'Royal flush'];
function rank5(cards) {
  const rs = cards.map((c) => c.r).sort((a, b) => b - a);
  const flush = cards.every((c) => c.s === cards[0].s);
  const uniq = [...new Set(rs)];
  let straightTop = 0;
  if (uniq.length === 5 && rs[0] - rs[4] === 4) straightTop = rs[0];
  if (uniq.length === 5 && rs[0] === 14 && rs[1] === 5) straightTop = 5; // wheel A-2-3-4-5
  const counts = Object.entries(rs.reduce((m, r) => ((m[r] = (m[r] || 0) + 1), m), {})).map(([r, n]) => [n, Number(r)]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const kick = counts.map((x) => x[1]);
  let cat;
  if (straightTop && flush) cat = straightTop === 14 ? 9 : 8;
  else if (counts[0][0] === 4) cat = 7;
  else if (counts[0][0] === 3 && counts[1][0] === 2) cat = 6;
  else if (flush) cat = 5;
  else if (straightTop) cat = 4;
  else if (counts[0][0] === 3) cat = 3;
  else if (counts[0][0] === 2 && counts[1][0] === 2) cat = 2;
  else if (counts[0][0] === 2) cat = 1;
  else cat = 0;
  const tiebreak = straightTop ? [straightTop] : kick;
  return { cat, name: HAND_NAMES[cat], score: tiebreak.reduce((a, r) => a * 15 + r, cat), pairRank: cat === 1 ? counts[0][1] : 0 };
}
function best7(cards) {
  let best = null;
  for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) {
    const five = cards.filter((_, i) => i !== a && i !== b);
    const r = rank5(five);
    if (!best || r.cat > best.cat || (r.cat === best.cat && r.score > best.score)) best = { ...r, cards: five };
  }
  return best;
}

// ---------- step games ----------
// Video Poker, Jacks or Better 9/6 (99.5% with perfect play)
const VP_PAY = { 9: 800, 8: 50, 7: 25, 6: 9, 5: 6, 4: 4, 3: 3, 2: 2, 1: 1, 0: 0 };
const vpMult = (hand) => { const r = rank5(hand); return r.cat === 1 ? (r.pairRank >= 11 ? 1 : 0) : VP_PAY[r.cat]; };
const vpName = (hand) => { const r = rank5(hand); return r.cat === 1 ? (r.pairRank >= 11 ? 'Jacks or better' : 'Low pair') : r.name; };

const TOWER = { easy: { cols: 4, traps: 1 }, medium: { cols: 3, traps: 1 }, hard: { cols: 2, traps: 1 }, expert: { cols: 3, traps: 2 } };
const TOWER_FLOORS = 8;
const towerMult = (lv, k) => { const t = TOWER[lv]; return round2(0.98 / ((t.cols - t.traps) / t.cols) ** k); };

const PENALTY_KICKS = 5, PENALTY_P = 3 / 5;
const penMult = (k) => round2(0.98 / PENALTY_P ** k);

const SHOTS = { bunt: { out: 0.1, bases: 1 }, liner: { out: 0.25, bases: 2 }, fences: { out: 0.4, bases: 4 } }; // Home Run Derby swings


// ---------- Balloon: pump, watch the multiplier grow, cash out before it pops ----------
const BALLOON = { easy: 0.9, medium: 0.8, hard: 0.66 }; // chance each pump survives
const BALLOON_MAX = 20;
const balloonMult = (lv, k) => round2(0.97 / BALLOON[lv] ** k);
// ---------- Road Cross: hop lane by lane across traffic ----------
const ROAD = { easy: 0.92, medium: 0.84, hard: 0.72, daredevil: 0.55 }; // chance each lane is safe
const ROAD_LANES = 10;
const roadMult = (lv, k) => round2(0.97 / ROAD[lv] ** k);
// First step that fails (1-based), or max+1 if every step is safe. Drawn up front from the fair seed.
const failAt = (rng, safe, max) => { for (let k = 1; k <= max; k++) if (rng() >= safe) return k; return max + 1; };

const STEP = {
  balloon: {
    start(rng, p) { const level = BALLOON[p.level] ? p.level : 'medium'; return { level, popAt: failAt(rng, BALLOON[level], BALLOON_MAX), pumps: 0 }; },
    act(st, action) {
      if (action === 'cashout') { if (!st.pumps) throw bad('Pump at least once'); return { mult: balloonMult(st.level, st.pumps) }; }
      if (action !== 'pump') throw bad('Unknown action');
      if (st.pumps + 1 === st.popAt) { st.popped = true; return { mult: 0 }; }
      st.pumps++;
      if (st.pumps === BALLOON_MAX) return { mult: balloonMult(st.level, BALLOON_MAX) };
      return {};
    },
    view: (st, done) => ({ level: st.level, pumps: st.pumps, popped: !!st.popped, max: BALLOON_MAX,
      currentMult: st.pumps ? balloonMult(st.level, st.pumps) : 0, nextMult: balloonMult(st.level, Math.min(BALLOON_MAX, st.pumps + 1)),
      chance: BALLOON[st.level], popAt: done ? st.popAt : undefined }),
    detail: (st) => ({ level: st.level, pumps: st.pumps, popAt: st.popAt }),
  },
  roadcross: {
    start(rng, p) { const level = ROAD[p.level] ? p.level : 'medium'; return { level, hitAt: failAt(rng, ROAD[level], ROAD_LANES), lane: 0 }; },
    act(st, action) {
      if (action === 'cashout') { if (!st.lane) throw bad('Cross at least one lane'); return { mult: roadMult(st.level, st.lane) }; }
      if (action !== 'hop') throw bad('Unknown action');
      if (st.lane + 1 === st.hitAt) { st.hit = true; return { mult: 0 }; }
      st.lane++;
      if (st.lane === ROAD_LANES) return { mult: roadMult(st.level, ROAD_LANES) };
      return {};
    },
    view: (st, done) => ({ level: st.level, lane: st.lane, hit: !!st.hit, lanes: ROAD_LANES,
      mults: Array.from({ length: ROAD_LANES }, (_, i) => roadMult(st.level, i + 1)), currentMult: st.lane ? roadMult(st.level, st.lane) : 0,
      hitAt: done ? st.hitAt : undefined }),
    detail: (st) => ({ level: st.level, lane: st.lane, hitAt: st.hitAt }),
  },
  videopoker: {
    start(rng) { const deck = shuffle(rng, 52).map(cardOf); return { deck, hand: deck.slice(0, 5), drawn: false }; },
    act(st, action, p) {
      if (action !== 'draw') throw bad('Unknown action');
      const hold = new Set((Array.isArray(p.hold) ? p.hold : []).map(Number).filter((i) => i >= 0 && i < 5));
      let next = 5;
      st.hand = st.hand.map((c, i) => (hold.has(i) ? c : st.deck[next++]));
      st.held = [...hold]; st.drawn = true;
      return { mult: vpMult(st.hand) };
    },
    view: (st) => ({ hand: st.hand, held: st.held || [], handName: vpName(st.hand), paytable: VP_PAY }),
    detail: (st) => ({ hand: st.hand, held: st.held, result: vpName(st.hand) }),
  },
  tower: {
    start(rng, p) {
      const level = TOWER[p.level] ? p.level : 'medium', t = TOWER[level];
      const traps = Array.from({ length: TOWER_FLOORS }, () => shuffle(rng, t.cols).slice(0, t.traps));
      return { level, traps, picks: [] };
    },
    act(st, action, p) {
      if (action === 'cashout') { if (!st.picks.length) throw bad('Climb at least one floor'); return { mult: towerMult(st.level, st.picks.length) }; }
      if (action !== 'pick') throw bad('Unknown action');
      const col = Math.floor(Number(p.col)), t = TOWER[st.level];
      if (!(col >= 0 && col < t.cols)) throw bad('Pick a tile');
      const floor = st.picks.length;
      st.picks.push(col);
      if (st.traps[floor].includes(col)) { st.lost = true; return { mult: 0 }; }
      if (st.picks.length === TOWER_FLOORS) return { mult: towerMult(st.level, TOWER_FLOORS) };
      return {};
    },
    view: (st, done) => ({ level: st.level, cols: TOWER[st.level].cols, floors: TOWER_FLOORS, picks: st.picks, lost: !!st.lost,
      mults: Array.from({ length: TOWER_FLOORS }, (_, i) => towerMult(st.level, i + 1)), currentMult: st.picks.length ? towerMult(st.level, st.picks.length) : 0,
      traps: done ? st.traps : undefined }),
    detail: (st) => ({ level: st.level, picks: st.picks, traps: st.traps }),
  },
  penalty: {
    start(rng) { return { rng, kicks: [] }; },
    act(st, action, p) {
      if (action === 'cashout') { const goals = st.kicks.length; if (!goals) throw bad('Take at least one kick'); return { mult: penMult(goals) }; }
      if (action !== 'shoot') throw bad('Unknown action');
      const zone = Math.floor(Number(p.zone));
      if (!(zone >= 0 && zone < 5)) throw bad('Pick where to shoot');
      const covered = shuffle(st.rng, 5).slice(0, 2); // the keeper covers 2 of the 5 zones
      const goal = !covered.includes(zone);
      st.kicks.push({ zone, covered, goal });
      if (!goal) { st.kicks.pop(); st.miss = { zone, covered }; return { mult: 0 }; }
      if (st.kicks.length === PENALTY_KICKS) return { mult: penMult(PENALTY_KICKS) };
      return {};
    },
    view: (st) => ({ kicks: st.kicks, miss: st.miss, max: PENALTY_KICKS, currentMult: st.kicks.length ? penMult(st.kicks.length) : 0,
      nextMult: penMult(Math.min(PENALTY_KICKS, st.kicks.length + 1)), mults: Array.from({ length: PENALTY_KICKS }, (_, i) => penMult(i + 1)) }),
    detail: (st) => ({ kicks: st.kicks, miss: st.miss }),
  },
  homerun: {
    start(rng) { return { rng, balls: [], survive: 1 }; },
    act(st, action, p) {
      const mult = () => round2(0.98 / st.survive);
      if (action === 'cashout') { if (!st.balls.length) throw bad('Take at least one pitch'); return { mult: mult() }; }
      if (action !== 'shot') throw bad('Unknown action');
      const shot = SHOTS[p.shot];
      if (!shot) throw bad('Pick a swing');
      const out = st.rng() < shot.out;
      st.balls.push({ shot: p.shot, out, bases: out ? 0 : shot.bases });
      if (out) return { mult: 0 };
      st.survive *= 1 - shot.out;
      if (st.balls.length === 6) return { mult: mult() };
      return {};
    },
    view: (st) => ({ balls: st.balls, bases: st.balls.reduce((a, b) => a + b.bases, 0), currentMult: st.balls.length && !st.balls.at(-1).out ? round2(0.98 / st.survive) : 0,
      shots: Object.fromEntries(Object.entries(SHOTS).map(([k, s]) => [k, { ...s, next: round2(0.98 / (st.survive * (1 - s.out))) }])) }),
    detail: (st) => ({ balls: st.balls }),
  },
  threecard: {
    // Three Card Poker: your bet is the Ante. See your 3 cards, then Fold or Play (another Ante).
    // Dealer needs Queen-high to qualify. Ante Bonus pays on a straight or better, win or lose.
    start(rng) { const d = shuffle(rng, 52).map(cardOf); return { you: d.slice(0, 3), dealer: d.slice(3, 6), stage: 'deal' }; },
    act(st, action) {
      if (action === 'fold') { st.stage = 'folded'; return { mult: 0 }; }
      if (action !== 'play') throw bad('Unknown action');
      st.stage = 'showdown';
      const r = threeCardPay(st.you, st.dealer);
      Object.assign(st, r);
      return { extraBet: st.bet, ret: r.ret * st.bet }; // the Play bet is one more Ante
    },
    view: (st, done) => ({ you: st.you, dealer: done ? st.dealer : null, stage: st.stage, youHand: tcRank(st.you).name,
      dealerHand: done ? tcRank(st.dealer).name : null, qualifies: st.qualifies, bonus: st.bonus, outcome: st.outcome, bonusTable: TCP_BONUS }),
    detail: (st) => ({ you: st.you, dealer: st.dealer, stage: st.stage, outcome: st.outcome }),
  },
  holdem: {
    // Casino Hold'em: ante, see the flop, then fold or call (2x ante). Dealer needs a pair of 4s to qualify.
    start(rng) { const d = shuffle(rng, 52).map(cardOf); return { you: [d[0], d[1]], dealer: [d[2], d[3]], board: d.slice(4, 9), stage: 'flop', ante: null }; },
    act(st, action) {
      st.ante = st.ante ?? st.bet; // the opening bet is the ante
      if (action === 'fold') { st.stage = 'folded'; return { mult: 0 }; }
      if (action !== 'call') throw bad('Unknown action');
      st.stage = 'showdown';
      const y = best7([...st.you, ...st.board]), d = best7([...st.dealer, ...st.board]);
      st.youHand = y; st.dealerHand = d;
      const qualifies = d.cat >= 2 || (d.cat === 1 && d.pairRank >= 4);
      const anteWin = { 9: 100, 8: 20, 7: 10, 6: 3, 5: 2 }[y.cat] || 1;
      let ret; // total returned, in antes; the call is 2 antes
      const better = y.cat > d.cat || (y.cat === d.cat && y.score > d.score), tie = y.cat === d.cat && y.score === d.score;
      if (!qualifies) ret = 1 + anteWin + 2;           // ante paid by table, call returned
      else if (tie) ret = 3;                            // everything back
      else if (better) ret = 1 + anteWin + 4;           // ante paid by table, call paid 1:1
      else ret = 0;
      st.qualifies = qualifies;
      return { extraBet: 2 * st.ante, ret: ret * st.ante };
    },
    view: (st, done) => ({ you: st.you, board: st.stage === 'flop' ? st.board.slice(0, 3) : st.board, dealer: done ? st.dealer : null, stage: st.stage,
      youHand: st.youHand?.name || best5Preview(st), dealerHand: done ? st.dealerHand?.name : null, qualifies: st.qualifies }),
    detail: (st) => ({ you: st.you, dealer: st.dealer, board: st.board, stage: st.stage }),
  },
};
function best5Preview(st) { const five = [...st.you, ...st.board.slice(0, 3)]; return rank5(five).name; }


// ---------- Lucky 7 Card: one card. Low (A–6), exactly 7, or High (8–K); or its colour ----------
const L7C = { low: 2.1, seven: 12.6, high: 2.1, red: 1.94, black: 1.94 }; // A–6 and 8–K are 24 cards each, sevens 4: ~97% RTP
function lucky7card(rng, p) {
  const pick = L7C[p.pick] ? p.pick : 'high';
  const card = cardOf(Math.floor(rng() * 52));
  const v = card.r === 14 ? 1 : card.r; // Ace = 1, J = 11, Q = 12, K = 13
  const band = v < 7 ? 'low' : v > 7 ? 'high' : 'seven';
  const colour = card.s === 'H' || card.s === 'D' ? 'red' : 'black';
  const won = pick === band || pick === colour;
  return { mult: won ? L7C[pick] : 0, detail: { card, value: v, band, colour, pick } };
}

// ---------- 32 Cards: players A–D start on 8, 9, 10 and 11 points ----------
// Each draws one card from a 32-card deck (6 to King, worth 6–13). Highest total wins; tied leaders draw again.
// Win chances (simulated, 4M rounds): A 7.83%, B 16.38%, C 29.31%, D 46.48%. Pays ~96.5%.
const C32 = [{ id: 'A', base: 8, mult: 12.3 }, { id: 'B', base: 9, mult: 5.9 }, { id: 'C', base: 10, mult: 3.3 }, { id: 'D', base: 11, mult: 2.08 }];
function cards32(rng, p) {
  const pick = C32.find((x) => x.id === p.pick) || C32[3];
  const deck = shuffle(rng, 32).map((i) => ({ v: 6 + Math.floor(i / 4), s: 'SHDC'[i % 4] }));
  const totals = Object.fromEntries(C32.map((x) => [x.id, x.base]));
  const draws = Object.fromEntries(C32.map((x) => [x.id, []]));
  let alive = C32.map((x) => x.id), n = 0;
  while (alive.length > 1 && n < deck.length) {
    for (const id of alive) { const c = deck[n++]; draws[id].push(c); totals[id] += c.v; if (n >= deck.length) break; }
    const best = Math.max(...alive.map((id) => totals[id]));
    alive = alive.filter((id) => totals[id] === best);
  }
  const winner = alive[0];
  return { mult: pick.id === winner ? pick.mult : 0, detail: { pick: pick.id, winner, totals, draws } };
}


// ---------- Bull Bull: Player vs Banker, five cards each ----------
// Find 3 cards that add up to a multiple of 10 (J, Q, K and 10 count 10, A counts 1). The other two cards give
// your bull (their total's last digit; 0 is Bull Bull, the best). No such 3 = no bull. A tie goes to the higher top card.
// Both sides are dealt the same way, so each wins half the time: 1.94x pays 97%.
const BULL = { player: 1.94, banker: 1.94 };
const bullVal = (c) => (c.r === 14 ? 1 : Math.min(c.r, 10));
const SUIT_ORDER = { D: 0, C: 1, H: 2, S: 3 };
const topScore = (c) => (c.r === 14 ? 1 : c.r) * 4 + SUIT_ORDER[c.s]; // K high, A low, then spades > hearts > clubs > diamonds
function bullOf(hand) {
  let best = { bull: 0, three: null };
  for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) for (let c = b + 1; c < 5; c++) {
    if ((bullVal(hand[a]) + bullVal(hand[b]) + bullVal(hand[c])) % 10) continue;
    const rest = hand.reduce((t, x, i) => (i === a || i === b || i === c ? t : t + bullVal(x)), 0) % 10 || 10;
    if (rest > best.bull) best = { bull: rest, three: [a, b, c] };
  }
  return { ...best, top: Math.max(...hand.map(topScore)) };
}
const bullName = (b) => (b === 10 ? 'Bull Bull' : b ? 'Bull ' + b : 'No bull');
function bullbull(rng, p) {
  const pick = BULL[p.pick] ? p.pick : 'player';
  const deck = shuffle(rng, 52);
  const player = [0, 2, 4, 6, 8].map((i) => cardOf(deck[i])), banker = [1, 3, 5, 7, 9].map((i) => cardOf(deck[i]));
  const pb = bullOf(player), bb = bullOf(banker);
  const outcome = pb.bull !== bb.bull ? (pb.bull > bb.bull ? 'player' : 'banker') : pb.top > bb.top ? 'player' : 'banker';
  return { mult: pick === outcome ? BULL[pick] : 0, detail: { player, banker, playerBull: pb.bull, bankerBull: bb.bull, playerThree: pb.three, bankerThree: bb.three,
    playerName: bullName(pb.bull), bankerName: bullName(bb.bull), outcome, pick } };
}

// ---------- Fan Tan: a pile of beans is counted off in fours; what's left (1–4) wins ----------
const FANTAN = { n1: 3.88, n2: 3.88, n3: 3.88, n4: 3.88, odd: 1.94, even: 1.94, small: 1.94, big: 1.94 }; // every bet ~97%
const fanWins = (pick, left) => pick === 'n' + left || (pick === 'odd' && left % 2 === 1) || (pick === 'even' && left % 2 === 0) || (pick === 'small' && left <= 2) || (pick === 'big' && left >= 3);
function fantan(rng, p) {
  const pick = FANTAN[p.pick] ? p.pick : 'odd';
  const left = 1 + Math.floor(rng() * 4);
  const beans = 4 * (6 + Math.floor(rng() * 7)) + left; // 25–76 beans, just for the show
  return { mult: fanWins(pick, left) ? FANTAN[pick] : 0, detail: { beans, left, pick } };
}


// ---------- Three Card Poker payouts (in Antes, both bets in: Ante + Play = 2) ----------
const tcRank = (h) => require('./games').threeCardRank(h); // loaded on use: games.js requires this file
const TCP_BONUS = { 6: 5, 5: 4, 4: 1 }; // Ante Bonus by hand category: straight flush 5:1, three of a kind 4:1, straight 1:1
function threeCardPay(you, dealer) {
  const y = tcRank(you), d = tcRank(dealer);
  const qualifies = d.cat > 1 || [...dealer].some((c) => c.r >= 12);
  const bonus = TCP_BONUS[y.cat] || 0;
  let ret, outcome;
  if (!qualifies) { ret = 3; outcome = 'noqualify'; }           // Ante pays 1:1, Play is returned
  else if (y.score > d.score) { ret = 4; outcome = 'win'; }      // both pay 1:1
  else if (y.score === d.score) { ret = 2; outcome = 'tie'; }    // both returned
  else { ret = 0; outcome = 'lose'; }
  return { ret: ret + bonus, qualifies, bonus, outcome };
}

// ---------- Craps: the whole bet plays out in one go ----------
// Pass Line: 7 or 11 wins on the come-out roll, 2, 3 or 12 loses; anything else is the point, then roll it again before a 7.
// Don't Pass is the opposite (12 on the come-out is a push). Field is one roll: 3, 4, 9, 10, 11 pay even money, 2 pays double, 12 triple.
const CRAPS = { pass: 2, dontpass: 2, field: 2, field2: 3, field12: 4 }; // Pass 98.6%, Don't Pass 98.6%, Field 97.2%
function crapsRun(rng) {
  const roll = () => { const a = 1 + Math.floor(rng() * 6), b = 1 + Math.floor(rng() * 6); return [a, b]; };
  const rolls = [roll()];
  const sum = (r) => r[0] + r[1];
  const first = sum(rolls[0]);
  let point = null, passWins;
  if ([7, 11].includes(first)) passWins = true;
  else if ([2, 3, 12].includes(first)) passWins = false;
  else {
    point = first;
    for (let i = 0; i < 500; i++) { const r = roll(); rolls.push(r); if (sum(r) === point) { passWins = true; break; } if (sum(r) === 7) { passWins = false; break; } }
    if (passWins === undefined) passWins = false;
  }
  return { rolls, point, passWins, first };
}
function craps(rng, p) {
  const pick = ['pass', 'dontpass', 'field'].includes(p.pick) ? p.pick : 'pass';
  if (pick === 'field') {
    const r = [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)], t = r[0] + r[1];
    const mult = t === 2 ? CRAPS.field2 : t === 12 ? CRAPS.field12 : [3, 4, 9, 10, 11].includes(t) ? CRAPS.field : 0;
    return { mult, detail: { pick, rolls: [r], total: t } };
  }
  const run = crapsRun(rng);
  let mult;
  if (pick === 'pass') mult = run.passWins ? CRAPS.pass : 0;
  else mult = run.first === 12 ? 1 : run.passWins ? 0 : CRAPS.dontpass;
  return { mult, detail: { pick, rolls: run.rolls, point: run.point, passWins: run.passWins } };
}

// ---------- Chuck-a-Luck: three dice in a cage, pick a number 1–6 ----------
const CHUCK = { 1: 2, 2: 3, 3: 15 }; // one die: even money; two: 2:1; all three: 14:1 (~97%)
function chuckaluck(rng, p) {
  const pick = Math.min(6, Math.max(1, Math.floor(Number(p.pick)) || 1));
  const dice = [0, 0, 0].map(() => 1 + Math.floor(rng() * 6));
  const hits = dice.filter((d) => d === pick).length;
  return { mult: CHUCK[hits] || 0, detail: { dice, pick, hits } };
}

const INSTANT2 = { baccarat, sicbo, zoo, carroulette, fishing, scratch, gems, lucky777, lucky7card, cards32, bullbull, fantan, craps, chuckaluck };

const CATALOG2 = [
  { id: 'baccarat', name: 'Baccarat', rtp: 98.9, group: 'cards', desc: 'Player or Banker: whose hand gets closest to 9?' },
  { id: 'holdem', name: "Casino Hold'em", rtp: 97.8, group: 'cards', desc: 'Poker vs the dealer. See the flop, then call or fold.' },
  { id: 'videopoker', name: 'Video Poker', rtp: 99.5, group: 'cards', desc: 'Jacks or Better. Hold the best cards, draw once.' },
  { id: 'sicbo', name: 'Sic Bo', rtp: 97, group: 'dice', desc: 'Three dice: big, small, odd, even, totals or a triple.' },
  { id: 'carroulette', name: 'Car Roulette', rtp: 97, group: 'wheels', desc: 'Pick a car. The light runs the ring; up to 65x.' },
  { id: 'zoo', name: 'Zoo Roulette', rtp: 97, group: 'wheels', desc: 'Beasts or birds? Back an animal or the golden shark.' },
  { id: 'fishing', name: 'Lucky Fishing', rtp: 96, group: 'arcade', desc: 'Cast your line. Calm water or the deep sea, up to 500x.' },
  { id: 'scratch', name: 'Scratch Card', rtp: 96, group: 'arcade', desc: 'Scratch 9 boxes. Match 3 symbols, win up to 1000x.' },
  { id: 'gems', name: 'Gem Match', rtp: 98, group: 'arcade', desc: 'Five gems. Pairs, trips and five of a kind pay.' },
  { id: 'lucky777', name: 'Lucky 777', rtp: 96, group: 'arcade', desc: 'Classic three-reel slot. Any 7 pays something back.' },
  { id: 'tower', name: 'Tower', rtp: 98, group: 'arcade', desc: 'Climb 8 floors, avoid the traps, cash out any time.' },
  { id: 'penalty', name: 'Penalty Shootout', rtp: 98, group: 'sports', desc: 'Pick your corner. Beat the keeper 5 times for 12x.' },
  { id: 'lucky7card', name: 'Lucky 7 Card', rtp: 97, group: 'cards', desc: 'One card. Low, exactly 7, or high? A 7 pays 12.6x.' },
  { id: 'cards32', name: '32 Cards', rtp: 96.5, group: 'cards', desc: 'Four players on 8, 9, 10 and 11. Highest total after a draw wins.' },
  { id: 'balloon', name: 'Balloon', rtp: 97, group: 'arcade', desc: 'Pump it up and cash out before it pops. Up to 20 pumps.' },
  { id: 'roadcross', name: 'Road Cross', rtp: 97, group: 'arcade', desc: 'Hop the chicken across 10 lanes of traffic. Cash out any time.' },
  { id: 'threecard', name: 'Three Card Poker', rtp: 98, group: 'cards', desc: 'Three cards vs the dealer. Ante, then play or fold. Bonus for a straight or better.' },
  { id: 'craps', name: 'Craps', rtp: 98.6, group: 'dice', desc: 'Pass Line, Don\'t Pass or the Field. Roll the point before a 7.' },
  { id: 'chuckaluck', name: 'Chuck-a-Luck', rtp: 97, group: 'dice', desc: 'Three dice in the cage. Pick a number: the more dice show it, the more you win.' },
  { id: 'bullbull', name: 'Bull Bull', rtp: 97, group: 'cards', desc: 'Five cards each. Make ten with three, the other two are your bull.' },
  { id: 'fantan', name: 'Fan Tan', rtp: 97, group: 'dice', desc: 'Beans are counted off in fours. Guess what is left: 1, 2, 3 or 4.' },
  { id: 'homerun', name: 'Home Run Derby', rtp: 98, group: 'sports', desc: 'Six pitches. Bunt, line drive or swing for the fences: bigger swings, bigger risk.' },
];

// Ten more American-style games live in games3.js and join the same lists.
const G3 = require('./games3');
Object.assign(INSTANT2, G3.INSTANT3);
Object.assign(STEP, G3.STEP3);
CATALOG2.push(...G3.CATALOG3);

module.exports = { bullOf, threeCardPay, crapsRun, INSTANT2, STEP, CATALOG2, rank5, best7, vpMult, META: { sicbo: SICBO, zoo: { animals: ZOO, group: ZOO_GROUP }, cars: CARS, fish: FISH, gems: GEM_PAYS, lucky7: LUCKY7, scratch: SCRATCH.filter((x) => x.s).map((x) => [x.s, x.m]), videopoker: VP_PAY, tower: TOWER, shots: SHOTS, lucky7card: L7C, cards32: C32, balloon: BALLOON, road: ROAD, bullbull: BULL, fantan: FANTAN, craps: CRAPS, chuckaluck: CHUCK, threecard: TCP_BONUS, ...G3.META3 } };
