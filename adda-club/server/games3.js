// Ten more house games, American style. FREE CHIPS ONLY, like everything in games.js / games2.js.
// Instant games return { mult, detail }. The Hot Hand step game applies its edge once (0.98 / chance).
const { shuffle } = require('./fair');

const round2 = (x) => Math.floor(x * 100) / 100;
const cardOf = (i) => ({ r: (i % 13) + 2, s: 'SHDC'[Math.floor(i / 13) % 4] }); // r: 2..14 (14 = A)
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const die = (rng) => 1 + Math.floor(rng() * 6);

// ---------- Casino War (6 decks) ----------
// Higher card wins 2x. A tie goes straight to war: win it for 1.5x, tie again and you get your bet back.
// Tie bet: 13x if the first two cards tie (~96%). Main bet ~98.3%.
const WAR = { win: 2, warWin: 1.5, warTie: 1, tie: 13 };
function war(rng, p) {
  const pick = p.pick === 'tie' ? 'tie' : 'war';
  const [you, dealer, you2, dealer2] = shuffle(rng, 52 * 6).slice(0, 4).map(cardOf);
  const tied = you.r === dealer.r;
  if (pick === 'tie') return { mult: tied ? WAR.tie : 0, detail: { pick, you, dealer, outcome: tied ? 'tie' : 'notie' } };
  if (!tied) return { mult: you.r > dealer.r ? WAR.win : 0, detail: { pick, you, dealer, outcome: you.r > dealer.r ? 'win' : 'lose' } };
  const outcome = you2.r > dealer2.r ? 'warwin' : you2.r < dealer2.r ? 'warlose' : 'wartie';
  return { mult: { warwin: WAR.warWin, warlose: 0, wartie: WAR.warTie }[outcome], detail: { pick, you, dealer, war: { you: you2, dealer: dealer2 }, outcome } };
}

// ---------- Red Dog (one deck) ----------
// Two cards. Will the third land strictly between them? The tighter the spread, the more it pays.
// Next to each other: push. A pair: a third of the same rank pays 12x, anything else pushes. (~97.3%)
const REDDOG = { 1: 8, 2: 5, 3: 3, wide: 2.2, trips: 12 };
function reddog(rng) {
  const [a, b, c] = shuffle(rng, 52).slice(0, 3).map(cardOf);
  const lo = Math.min(a.r, b.r), hi = Math.max(a.r, b.r);
  let mult, outcome, spread = null;
  if (a.r === b.r) { outcome = c.r === a.r ? 'trips' : 'pairpush'; mult = c.r === a.r ? REDDOG.trips : 1; }
  else if (hi - lo === 1) { outcome = 'consecutive'; mult = 1; }
  else { spread = hi - lo - 1; const inside = c.r > lo && c.r < hi; outcome = inside ? 'inside' : 'outside'; mult = inside ? REDDOG[spread] || REDDOG.wide : 0; }
  return { mult, detail: { cards: [a, b, c], spread, outcome } };
}

// ---------- Money Wheel (Big Six style, 54 slots) ----------
const MW_COUNT = { 1: 24, 2: 15, 5: 7, 10: 4, 20: 2, joker: 1, flag: 1 };
const MONEYWHEEL = Object.fromEntries(Object.entries(MW_COUNT).map(([k, n]) => [k, round2((0.98 * 54) / n)])); // ~97.8–98%
// Fixed layout: each symbol spread evenly round the wheel.
const MW_SLOTS = Object.entries(MW_COUNT).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => ({ k, at: k === 'joker' ? 0 : k === 'flag' ? 0.5 : (i + 0.5) / n + k.length * 1e-4 })))
  .sort((x, y) => x.at - y.at).map((x) => x.k);
function moneywheel(rng, p) {
  const pick = MW_COUNT[p.pick] ? String(p.pick) : '1';
  const slot = Math.floor(rng() * 54), land = MW_SLOTS[slot];
  return { mult: land === pick ? MONEYWHEEL[pick] : 0, detail: { pick, slot, land } };
}

// ---------- Speed Bingo (75 balls, 35 called) ----------
const BINGO = { calls: 35, pays: { 1: 2.4, 2: 7.5, 3: 20, 4: 40 } }; // 4 = four or more lines (~96.5%)
const BINGO_LINES = [
  ...[0, 1, 2, 3, 4].map((r) => [0, 1, 2, 3, 4].map((c) => r * 5 + c)),
  ...[0, 1, 2, 3, 4].map((c) => [0, 1, 2, 3, 4].map((r) => r * 5 + c)),
  [0, 6, 12, 18, 24], [4, 8, 12, 16, 20],
];
function bingo(rng) {
  const card = new Array(25);
  for (let c = 0; c < 5; c++) shuffle(rng, 15).slice(0, 5).forEach((n, r) => { card[r * 5 + c] = c * 15 + n + 1; });
  card[12] = 0; // free space
  const balls = shuffle(rng, 75).slice(0, BINGO.calls).map((n) => n + 1);
  const called = new Set(balls);
  const hit = card.map((v, i) => i === 12 || called.has(v));
  const lines = BINGO_LINES.map((l, i) => (l.every((x) => hit[x]) ? i : -1)).filter((i) => i >= 0);
  return { mult: BINGO.pays[Math.min(4, lines.length)] || 0, detail: { card, balls, lines } };
}

// ---------- Pick 3 (a daily-numbers style draw) ----------
// Straight: your 3 digits in order, 980x. Box: 3 different digits in any order, 163.33x. (98%)
const PICK3 = { straight: 980, box: 163.33 };
function pick3(rng, p) {
  const raw = p.pick == null ? '777' : String(p.pick);
  if (!/^\d{3}$/.test(raw)) throw bad('Pick 3 digits, 0–9');
  const mode = p.mode === 'box' ? 'box' : 'straight';
  if (mode === 'box' && new Set(raw).size < 3) throw bad('Box needs 3 different digits');
  const draw = [0, 0, 0].map(() => Math.floor(rng() * 10)).join('');
  const win = mode === 'straight' ? draw === raw : [...draw].sort().join('') === [...raw].sort().join('');
  return { mult: win ? PICK3[mode] : 0, detail: { pick: raw, mode, draw } };
}

// ---------- Shell Game ----------
const SHELL = 2.94; // 1 in 3 (98%)
function shell(rng, p) {
  const pick = [1, 2, 3].includes(Number(p.pick)) ? Number(p.pick) : 1;
  const ball = 1 + Math.floor(rng() * 3), shuffles = 6 + Math.floor(rng() * 5);
  return { mult: ball === pick ? SHELL : 0, detail: { pick, ball, shuffles } };
}

// ---------- Hot Dice (six dice, classic dice-scoring) ----------
// 1 = 100, 5 = 50, three of a kind = face × 100 (three 1s = 1000), more of a kind multiplies it
// (4 of a kind = 2× the triple, 5 = 3×, 6 = 4×), a 1–6 straight = 1500, three pairs = 750. Pays by score (~97.3%).
const HOTDICE = [[200, 0.5], [300, 1], [500, 1.5], [750, 2.2], [1000, 3], [1500, 5], [2000, 10]];
function diceScore(d) {
  const c = [0, 0, 0, 0, 0, 0, 0]; d.forEach((x) => c[x]++);
  if (c.slice(1).every((x) => x === 1)) return { score: 1500, label: 'Straight 1–6' };
  if (c.filter((x) => x === 2).length === 3) return { score: 750, label: 'Three pairs' };
  let score = 0, best = 0;
  for (let f = 1; f <= 6; f++) {
    const n = c[f];
    if (n >= 3) { score += (f === 1 ? 1000 : f * 100) * (n - 2); best = Math.max(best, n); }
    else { if (f === 1) score += 100 * n; if (f === 5) score += 50 * n; }
  }
  const label = score === 0 ? 'Bust' : best === 6 ? 'Six of a kind!' : best === 5 ? 'Five of a kind' : best === 4 ? 'Four of a kind' : best === 3 ? 'Three of a kind' : 'Points';
  return { score, label };
}
function hotdice(rng) {
  const dice = [0, 0, 0, 0, 0, 0].map(() => die(rng));
  const { score, label } = diceScore(dice);
  let mult = 0; for (const [min, m] of HOTDICE) if (score >= min) mult = m;
  return { mult, detail: { dice, score, label } };
}

// ---------- Field Goal ----------
const FIELDGOAL = { 20: 0.92, 35: 0.75, 50: 0.5, 60: 0.25 }; // chance it's good
const FG_PAY = Object.fromEntries(Object.entries(FIELDGOAL).map(([y, p]) => [y, round2(0.98 / p)]));
function fieldgoal(rng, p) {
  const yards = FIELDGOAL[p.pick] ? String(p.pick) : '35';
  const good = rng() < FIELDGOAL[yards];
  const miss = good ? null : ['wide left', 'wide right', 'short', 'blocked'][Math.floor(rng() * 4)];
  return { mult: good ? FG_PAY[yards] : 0, detail: { yards: Number(yards), good, miss } };
}

// ---------- Bowling (one frame) ----------
// Straight ball: steadier, more spares. Hook: more strikes, more open frames. Strike or spare pays. (~97%)
const BOWLING = {
  straight: { strike: 0.2, spare: 0.45, pays: { strike: 2.5, spare: 1.04 } },
  hook: { strike: 0.36, spare: 0.2, pays: { strike: 2.2, spare: 0.9 } },
};
function bowling(rng, p) {
  const style = p.pick === 'hook' ? 'hook' : 'straight', b = BOWLING[style];
  const t = rng();
  let first, second = null, result;
  if (t < b.strike) { result = 'strike'; first = 10; }
  else if (t < b.strike + b.spare) { result = 'spare'; first = 5 + Math.floor(rng() * 5); second = 10 - first; }
  else { result = 'open'; first = 3 + Math.floor(rng() * 7); second = Math.floor(rng() * (10 - first)); }
  return { mult: b.pays[result] || 0, detail: { style, first, second, result } };
}

const INSTANT3 = { war, reddog, moneywheel, bingo, pick3, shell, hotdice, fieldgoal, bowling };

// ---------- Hot Hand (basketball, step game) ----------
// Keep shooting: a miss ends it, cash out any time. Up to 8 shots.
const HOOPS = { two: { miss: 0.25, pts: 2 }, three: { miss: 0.45, pts: 3 } };
const STEP3 = {
  hoops: {
    start(rng) { return { rng, shots: [], survive: 1 }; },
    act(st, action, p) {
      const mult = () => round2(0.98 / st.survive);
      if (action === 'cashout') { if (!st.shots.length) throw bad('Take at least one shot'); return { mult: mult() }; }
      if (action !== 'shoot') throw bad('Unknown action');
      const shot = HOOPS[p.shot];
      if (!shot) throw bad('Pick a shot');
      const miss = st.rng() < shot.miss;
      st.shots.push({ shot: p.shot, made: !miss, pts: miss ? 0 : shot.pts });
      if (miss) return { mult: 0 };
      st.survive *= 1 - shot.miss;
      if (st.shots.length === 8) return { mult: mult() };
      return {};
    },
    view: (st) => ({ shots: st.shots, points: st.shots.reduce((a, s) => a + s.pts, 0), currentMult: st.shots.length && st.shots.at(-1).made ? round2(0.98 / st.survive) : 0,
      options: Object.fromEntries(Object.entries(HOOPS).map(([k, s]) => [k, { ...s, next: round2(0.98 / (st.survive * (1 - s.miss))) }])) }),
    detail: (st) => ({ shots: st.shots }),
  },
};

const CATALOG3 = [
  { id: 'war', name: 'Casino War', rtp: 98.3, group: 'cards', desc: 'One card each. Higher card wins. Tie? It goes to war.' },
  { id: 'reddog', name: 'Red Dog', rtp: 97.3, group: 'cards', desc: 'Will the third card land between the first two?' },
  { id: 'moneywheel', name: 'Money Wheel', rtp: 97.8, group: 'wheels', desc: 'The big carnival wheel. Bet on 1, 2, 5, 10, 20 or a star, up to 52x.' },
  { id: 'hotdice', name: 'Hot Dice', rtp: 97.3, group: 'dice', desc: 'Roll six dice. Triples, three pairs and straights pay big.' },
  { id: 'pick3', name: 'Pick 3', rtp: 98, group: 'dice', desc: 'Pick three digits. Exact order pays 980x.' },
  { id: 'bingo', name: 'Speed Bingo', rtp: 96.5, group: 'arcade', desc: '35 balls called fast. Every line on your card pays.' },
  { id: 'shell', name: 'Shell Game', rtp: 98, group: 'arcade', desc: 'Keep your eye on the ball. Three cups, 2.94x.' },
  { id: 'fieldgoal', name: 'Field Goal', rtp: 98, group: 'sports', desc: 'Pick your distance. A 60-yarder pays 3.92x.' },
  { id: 'hoops', name: 'Hot Hand', rtp: 98, group: 'sports', desc: 'Keep shooting hoops. Miss and it ends, cash out any time.' },
  { id: 'bowling', name: 'Bowling', rtp: 97, group: 'sports', desc: 'One frame. Roll a strike or pick up the spare.' },
];

const META3 = { war: WAR, reddog: REDDOG, moneywheel: { pays: MONEYWHEEL, slots: MW_SLOTS }, bingo: BINGO, pick3: PICK3, shell: SHELL, hotdice: HOTDICE, fieldgoal: FG_PAY, bowling: BOWLING };

module.exports = { INSTANT3, STEP3, CATALOG3, META3, diceScore, MW_SLOTS, BINGO_LINES };
