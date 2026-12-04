/* Ludo and Rummy against the computer. Free play: no chips, nothing on the server. */
const FunGames = {};
Object.assign(GAME_COLORS, { ludo: ['#ef4444', '#3b82f6'], rummy: ['#9333ea', '#f43f5e'] });
Object.assign(GAME_ICONS, { ludo: '🎲', rummy: '🃏' });
const rnd = (n) => Math.floor(Math.random() * n);
const shuffleArr = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ======================= LUDO =======================
// 15x15 board. The main track has 52 squares, clockwise from red's start square.
const LUDO_TRACK = (() => {
  const p = [];
  for (let c = 1; c <= 5; c++) p.push([6, c]);
  for (let r = 5; r >= 0; r--) p.push([r, 6]);
  p.push([0, 7]);
  for (let r = 0; r <= 5; r++) p.push([r, 8]);
  for (let c = 9; c <= 14; c++) p.push([6, c]);
  p.push([7, 14]);
  for (let c = 14; c >= 9; c--) p.push([8, c]);
  for (let r = 9; r <= 14; r++) p.push([r, 8]);
  p.push([14, 7]);
  for (let r = 14; r >= 9; r--) p.push([r, 6]);
  for (let c = 5; c >= 0; c--) p.push([8, c]);
  p.push([7, 0]); p.push([6, 0]);
  return p;
})();
const LUDO_P = [ // turn order is clockwise
  { name: 'You', color: '#ef4444', cls: 'red', start: 0, home: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]], base: [[1, 1], [1, 4], [4, 1], [4, 4]], area: [0, 0] },
  { name: 'Green bot', color: '#22c55e', cls: 'green', start: 13, home: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]], base: [[1, 10], [1, 13], [4, 10], [4, 13]], area: [0, 9] },
  { name: 'Yellow bot', color: '#eab308', cls: 'yellow', start: 26, home: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]], base: [[10, 10], [10, 13], [13, 10], [13, 13]], area: [9, 9] },
  { name: 'Blue bot', color: '#3b82f6', cls: 'blue', start: 39, home: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]], base: [[10, 1], [10, 4], [13, 1], [13, 4]], area: [9, 0] },
];
const LUDO_SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const DIE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
// token position: -1 = in base, 0..50 = main track (relative to own start), 51..55 = home column, 56 = home
const absOf = (pl, pos) => (pos >= 0 && pos <= 50 ? (LUDO_P[pl].start + pos) % 52 : null);
function cellOf(pl, pos, k) {
  if (pos === -1) return LUDO_P[pl].base[k];
  if (pos <= 50) return LUDO_TRACK[absOf(pl, pos)];
  if (pos <= 55) return LUDO_P[pl].home[pos - 51];
  return null;
}

FunGames.ludo = (el) => {
  let dead = false, tokens, turn, die, rolled, sixes, finished, busy = false;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  el.innerHTML = `<div class="ludo-wrap"><div class="ludo" id="board"></div>
    <div class="card ludo-side"><div class="ludo-turn" id="turn"></div><div class="ludo-die" id="die">🎲</div>
      <button class="btn primary big" id="roll">Roll</button><div class="muted" id="msg" style="min-height:44px"></div>
      <div id="standings"></div><button class="btn small" id="restart">New game</button>
      <p class="muted" style="font-size:12px;margin:0">Roll a 6 to bring a token out. A 6 or a capture gives another roll. ★ squares are safe. You need the exact number to get home.</p></div></div>`;
  const reset = () => { tokens = LUDO_P.map(() => [-1, -1, -1, -1]); turn = 0; die = 0; rolled = false; sixes = 0; finished = []; render(); next(); };

  function legal(pl, d) {
    return tokens[pl].map((pos, k) => {
      if (pos === 56) return null;
      if (pos === -1) return d === 6 ? { k, to: 0 } : null;
      if (pos + d > 56) return null;
      return { k, to: pos + d };
    }).filter(Boolean);
  }
  function victimsAt(pl, to) { // opponents captured by landing on `to`
    const a = absOf(pl, to);
    if (a == null || LUDO_SAFE.has(a)) return [];
    const out = [];
    tokens.forEach((ts, q) => { if (q !== pl) ts.forEach((pos, k) => { if (absOf(q, pos) === a) out.push([q, k]); }); });
    return out;
  }
  function render() {
    const occ = {};
    tokens.forEach((ts, pl) => ts.forEach((pos, k) => { const c = cellOf(pl, pos, k); if (c) (occ[c.join()] ||= []).push([pl, k]); }));
    const homeCount = tokens.map((ts) => ts.filter((p) => p === 56).length);
    const moves = turn === 0 && rolled && !busy ? legal(0, die) : [];
    const movable = new Set(moves.map((m) => m.k));
    let html = '';
    LUDO_P.forEach((P, i) => { html += `<div class="l-base ${P.cls}" style="grid-row:${P.area[0] + 1}/span 6;grid-column:${P.area[1] + 1}/span 6"><div></div></div>`; });
    LUDO_TRACK.forEach(([r, c], i) => {
      const owner = LUDO_P.findIndex((P) => P.start === i);
      html += `<div class="l-cell ${owner >= 0 ? 'start ' + LUDO_P[owner].cls : ''}" style="grid-row:${r + 1};grid-column:${c + 1}">${LUDO_SAFE.has(i) && owner < 0 ? '<i>★</i>' : ''}</div>`;
    });
    LUDO_P.forEach((P) => P.home.forEach(([r, c]) => { html += `<div class="l-cell homecol ${P.cls}" style="grid-row:${r + 1};grid-column:${c + 1}"></div>`; }));
    html += `<div class="l-center" style="grid-row:7/span 3;grid-column:7/span 3">${homeCount.map((n, i) => `<span class="${LUDO_P[i].cls}">${n ? '●'.repeat(n) : ''}</span>`).join('')}</div>`;
    for (const [key, list] of Object.entries(occ)) {
      const [r, c] = key.split(',').map(Number);
      html += `<div class="l-stack n${Math.min(list.length, 4)}" style="grid-row:${r + 1};grid-column:${c + 1}">${list.map(([pl, k]) =>
        `<button class="l-tok ${LUDO_P[pl].cls} ${pl === 0 && movable.has(k) ? 'can' : ''}" data-k="${pl === 0 ? k : ''}" aria-label="${LUDO_P[pl].name} token"></button>`).join('')}</div>`;
    }
    $('#board', el).innerHTML = html;
    $('#turn', el).innerHTML = `<span class="dot" style="background:${LUDO_P[turn].color}"></span> ${turn === 0 ? 'Your turn' : LUDO_P[turn].name}`;
    $('#die', el).textContent = die ? DIE[die] : '🎲';
    $('#roll', el).disabled = !(turn === 0 && !rolled && !busy && !finished.includes(0));
    $('#standings', el).innerHTML = finished.length ? finished.map((p, i) => `<div>${['🥇', '🥈', '🥉'][i] || ''} ${LUDO_P[p].name}</div>`).join('') : '';
    $$('.l-tok.can', el).forEach((b) => b.onclick = () => { const m = moves.find((x) => x.k === Number(b.dataset.k)); if (m) doMove(0, m); });
  }
  const say = (t) => { $('#msg', el).innerHTML = t; };

  async function roll() {
    busy = true; render();
    for (let i = 0; i < 6; i++) { die = 1 + rnd(6); $('#die', el).textContent = DIE[die]; $('#die', el).classList.toggle('shake'); await wait(70); if (dead) return; }
    die = 1 + rnd(6); rolled = true; busy = false;
    sixes = die === 6 ? sixes + 1 : 0;
    if (sixes === 3) { say(`${LUDO_P[turn].name} rolled three 6s: turn lost.`); sixes = 0; render(); await wait(800); return endTurn(false); }
    const moves = legal(turn, die);
    render();
    if (!moves.length) { say(`${turn === 0 ? 'You' : LUDO_P[turn].name} rolled ${die}: no move.`); await wait(turn === 0 ? 900 : 600); return endTurn(false); }
    if (turn === 0) {
      const same = moves.every((m) => tokens[0][m.k] === tokens[0][moves[0].k]);
      if (moves.length === 1 || same) { await wait(250); return doMove(0, moves[0]); }
      say('Tap a glowing token to move it.');
    } else { await wait(450); doMove(turn, botPick(turn, moves)); }
  }
  function botPick(pl, moves) {
    const score = (m) => {
      const from = tokens[pl][m.k];
      let s = m.to / 10;
      if (victimsAt(pl, m.to).length) s += 50;
      if (m.to === 56) s += 40;
      if (from === -1) s += 30;
      if (m.to >= 51) s += 15;
      const a = absOf(pl, m.to);
      if (a != null && LUDO_SAFE.has(a)) s += 10;
      // danger: an opponent 1..6 squares behind the new square
      if (a != null && !LUDO_SAFE.has(a)) tokens.forEach((ts, q) => { if (q !== pl) ts.forEach((pos) => { const qa = absOf(q, pos); if (qa != null) { const gap = (a - qa + 52) % 52; if (gap >= 1 && gap <= 6) s -= 12; } }); });
      return s + Math.random() * 3;
    };
    return moves.reduce((b, m) => (score(m) > score(b) ? m : b));
  }
  async function doMove(pl, m) {
    busy = true;
    const from = tokens[pl][m.k];
    if (from === -1) tokens[pl][m.k] = 0;
    else for (let p = from + 1; p <= m.to; p++) { tokens[pl][m.k] = p; render(); await wait(110); if (dead) return; }
    const caught = victimsAt(pl, tokens[pl][m.k]);
    caught.forEach(([q, k]) => { tokens[q][k] = -1; });
    busy = false;
    let extra = die === 6 || caught.length > 0 || tokens[pl][m.k] === 56;
    if (caught.length) say(`${pl === 0 ? 'You' : LUDO_P[pl].name} captured ${caught.map(([q]) => LUDO_P[q].name).join(', ')}! 💥`);
    else if (tokens[pl][m.k] === 56) say(`${pl === 0 ? 'Your' : LUDO_P[pl].name + "'s"} token reached home! 🏠`);
    else say('');
    if (tokens[pl].every((p) => p === 56) && !finished.includes(pl)) {
      finished.push(pl); extra = false;
      if (pl === 0) say(finished.length === 1 ? '🎉 You won!' : `You finished #${finished.length}.`);
    }
    render();
    await wait(350);
    endTurn(extra);
  }
  function endTurn(extra) {
    if (dead) return;
    rolled = false;
    const active = [0, 1, 2, 3].filter((p) => !finished.includes(p));
    if (finished.includes(0) || active.length <= 1) {
      active.forEach((p) => finished.includes(p) || finished.push(p));
      render(); say(finished[0] === 0 ? '🎉 You won! Play again?' : `${LUDO_P[finished[0]].name} won. You came #${finished.indexOf(0) + 1}. Play again?`);
      $('#roll', el).disabled = true; return;
    }
    if (!extra || finished.includes(turn)) { sixes = 0; do { turn = (turn + 1) % 4; } while (finished.includes(turn)); }
    render(); next();
  }
  function next() { if (turn !== 0) setTimeout(() => !dead && roll(), 500); }
  $('#roll', el).onclick = () => { if (turn === 0 && !rolled && !busy) roll(); };
  $('#restart', el).onclick = () => { if (busy) return; say(''); reset(); };
  reset();
  return () => { dead = true; };
};

// ======================= RUMMY (13 cards, 1 vs computer) =======================
// Make at least 2 sequences, one of them pure (no joker). The rest can be sequences or sets.
const R_SUITS = 'SHDC';
const rPts = (c) => (c.pj ? 0 : c.r >= 10 ? 10 : c.r);
function rummyDeck() {
  const d = []; let id = 0;
  for (let k = 0; k < 2; k++) for (const s of R_SUITS) for (let r = 2; r <= 14; r++) d.push({ id: id++, r, s });
  d.push({ id: id++, pj: true }, { id: id++, pj: true });
  return shuffleArr(d);
}
// every meld in `hand` as a bitmask: { mask, seq, pure }
function allMelds(hand, wild) {
  const isJ = (c) => c.pj || c.r === wild;
  const jokers = hand.map((c, i) => (isJ(c) ? i : -1)).filter((i) => i >= 0);
  const found = new Map();
  const add = (idx, seq, pure) => { const mask = idx.reduce((m, i) => m | (1 << i), 0); const f = found.get(mask); if (f) { f.pure ||= pure; f.seq ||= seq; } else found.set(mask, { mask, seq, pure, idx }); };
  const combos = (arr, k, from = 0, cur = [], out = []) => { if (cur.length === k) { out.push(cur.slice()); return out; } for (let i = from; i < arr.length; i++) { cur.push(arr[i]); combos(arr, k, i + 1, cur, out); cur.pop(); } return out; };
  // sequences
  for (const s of R_SUITS) {
    const byRank = {}; hand.forEach((c, i) => { if (!c.pj && c.s === s) (byRank[c.r] ||= []).push(i); });
    for (let start = 1; start <= 12; start++) {
      for (let len = 3; start + len - 1 <= 14 && len <= 13; len++) {
        const ranks = Array.from({ length: len }, (_, j) => (start + j === 1 ? 14 : start + j));
        // choose for each rank: one of its natural cards, or "missing" (filled with a joker)
        const walk = (j, used, missing) => {
          if (missing > jokers.length) return;
          if (j === len) {
            if (used.length === 0) return;
            if (!missing) { add(used, true, true); return; }
            const free = jokers.filter((x) => !used.includes(x));
            if (free.length < missing) return;
            for (const js of combos(free, missing)) add([...used, ...js], true, false);
            return;
          }
          for (const i of byRank[ranks[j]] || []) walk(j + 1, [...used, i], missing);
          walk(j + 1, used, missing + 1);
        };
        walk(0, [], 0);
      }
    }
  }
  // sets: one rank, different suits, 3 or 4 cards
  const byR = {}; hand.forEach((c, i) => { if (!c.pj) (byR[c.r] ||= []).push(i); });
  for (const idxs of Object.values(byR)) {
    for (let k = 1; k <= 4; k++) for (const nat of combos(idxs, k)) {
      if (new Set(nat.map((i) => hand[i].s)).size !== k) continue;
      const free = jokers.filter((x) => !nat.includes(x));
      for (let t = Math.max(0, 3 - k); k + t <= 4 && t <= free.length; t++) for (const js of combos(free, t)) add([...nat, ...js], false, false);
    }
  }
  return [...found.values()];
}
// best arrangement: DP over subsets; state = (sequences: 0/1/2+, has pure: 0/1)
function rummyBest(hand, wild) {
  const n = hand.length, melds = allMelds(hand, wild);
  const pts = hand.map((c) => (c.pj || c.r === wild ? 0.01 : rPts(c)));
  const byLow = Array.from({ length: n }, () => []);
  for (const m of melds) byLow[Math.min(...m.idx)].push(m);
  const memo = new Map();
  const g = (mask) => {
    if (mask === 0) return { v: [0, Infinity, Infinity, Infinity, Infinity, Infinity], ch: [] };
    let r = memo.get(mask); if (r) return r;
    let b = 0; while (!(mask & (1 << b))) b++;
    const v = Array(6).fill(Infinity), ch = Array(6).fill(null);
    const dw = g(mask & ~(1 << b));
    for (let k = 0; k < 6; k++) if (dw.v[k] + pts[b] < v[k]) { v[k] = dw.v[k] + pts[b]; ch[k] = { m: null, rest: mask & ~(1 << b), k }; }
    for (const m of byLow[b]) {
      if (!(m.mask & (1 << b)) || (m.mask & mask) !== m.mask) continue;
      const c = g(mask & ~m.mask);
      for (let k = 0; k < 6; k++) {
        if (c.v[k] === Infinity) continue;
        const nk = Math.min(2, (k >> 1) + (m.seq ? 1 : 0)) * 2 + ((k & 1) | (m.pure ? 1 : 0));
        if (c.v[k] < v[nk]) { v[nk] = c.v[k]; ch[nk] = { m, rest: mask & ~m.mask, k }; }
      }
    }
    r = { v, ch }; memo.set(mask, r); return r;
  };
  const full = (1 << n) - 1, root = g(full);
  const penalty = [45, 25, 30, 12, 30, 0]; // nudges toward a pure sequence and a second sequence
  let bestK = 0; for (let k = 1; k < 6; k++) if (root.v[k] + penalty[k] < root.v[bestK] + penalty[bestK]) bestK = k;
  const groups = [], loose = [];
  for (let mask = full, k = bestK; mask;) { const c = g(mask).ch[k]; if (c.m) groups.push(c.m); else loose.push(Math.log2(mask & ~c.rest)); mask = c.rest; k = c.k; }
  const valid = root.v[5] < 0.005;
  // points if the game ended now: everything counts until there is a pure sequence (cap 80)
  const looseBestPts = Math.floor(root.v[bestK]);
  const points = Math.min(80, valid ? 0 : (bestK & 1) ? looseBestPts : Math.floor(hand.reduce((a, c, i) => a + (pts[i] >= 1 ? pts[i] : 0), 0)));
  return { score: root.v[bestK] + penalty[bestK], groups, loose, valid, points, k: bestK };
}

FunGames.rummy = (el) => {
  let dead = false, stock, pile, me, bot, wild, cut, phase, sel = null, order = 'group', over = false;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const cHtml = (c, extra = '') => (c.pj ? `<span class="pcard joker ${extra}">🃏<small>JOKER</small></span>` : cardHtml(c).replace('class="pcard', `class="pcard ${extra} ${c.r === wild ? 'wild' : ''}`));
  el.innerHTML = `<div class="rummy">
    <div class="r-top"><div class="r-bot"><b>🤖 Computer</b> <span class="muted" id="botinfo"></span><div class="r-backs" id="backs"></div></div>
      <div class="r-wild"><span class="muted">Wild joker</span><div id="wild"></div></div></div>
    <div class="r-table"><button class="r-stock" id="stock"><span class="pcard back"></span><small id="left"></small></button><button class="r-pile" id="pile"></button><div class="r-msg" id="msg"></div></div>
    <div class="r-hand" id="hand"></div>
    <div class="row r-acts"><button class="btn" id="sort">Sort by suit</button><button class="btn" id="grp">Group melds</button><span style="flex:1"></span>
      <button class="btn" id="discard" disabled>Discard</button><button class="btn primary" id="declare" disabled>Declare</button><button class="btn small" id="restart">New game</button></div>
    <p class="muted" style="font-size:12px">Draw from the deck or the open pile, then discard one card. Win by arranging all 13 cards into sequences and sets: at least 2 sequences, and one must be <b>pure</b> (no joker). Printed 🃏 and every card of the wild rank are jokers.</p></div>`;
  const deal = () => {
    stock = rummyDeck(); me = stock.splice(0, 13); bot = stock.splice(0, 13);
    cut = stock.shift(); wild = cut.pj ? 14 : cut.r; stock.push(cut);
    pile = [stock.shift()]; phase = 'draw'; sel = null; over = false;
    say('Your turn: draw a card from the deck or the open pile.'); render();
  };
  const say = (t) => { $('#msg', el).innerHTML = t; };
  function draw(from) {
    if (stock.length === 0) { const top = pile.pop(); stock = shuffleArr(pile); pile = [top]; }
    return from === 'pile' ? pile.pop() : stock.shift();
  }
  function render() {
    const best = rummyBest(me, wild);
    let rows;
    if (order === 'group') rows = [...best.groups.map((g) => ({ idx: g.idx.slice().sort((a, b) => sortKey(me[a]) - sortKey(me[b])), label: g.seq ? (g.pure ? 'Pure sequence ✓' : 'Sequence') : 'Set' })), ...(best.loose.length ? [{ idx: best.loose.slice().sort((a, b) => sortKey(me[a]) - sortKey(me[b])), label: 'Unmatched' }] : [])];
    else rows = R_SUITS.split('').map((s) => ({ idx: me.map((c, i) => i).filter((i) => !me[i].pj && me[i].s === s).sort((a, b) => me[a].r - me[b].r), label: '' })).concat([{ idx: me.map((c, i) => i).filter((i) => me[i].pj), label: '' }]).filter((r) => r.idx.length);
    $('#hand', el).innerHTML = rows.map((r) => `<div class="r-group ${r.label === 'Unmatched' ? 'loose' : ''}"><div class="r-cards">${r.idx.map((i) => `<button class="r-card ${sel === me[i].id ? 'sel' : ''}" data-id="${me[i].id}">${cHtml(me[i])}</button>`).join('')}</div>${r.label ? `<small>${r.label}</small>` : ''}</div>`).join('');
    $('#wild', el).innerHTML = cHtml(cut, 'mini');
    $('#backs', el).innerHTML = '<span class="pcard back mini"></span>'.repeat(Math.min(bot.length, 13));
    $('#left', el).textContent = stock.length + ' left';
    $('#pile', el).innerHTML = pile.length ? cHtml(pile[pile.length - 1]) : '<span class="pcard empty"></span>';
    const myTurn = !over && (phase === 'draw' || phase === 'discard');
    $('#stock', el).disabled = $('#pile', el).disabled = !(myTurn && phase === 'draw');
    $('#discard', el).disabled = !(phase === 'discard' && sel != null && !over);
    $('#declare', el).disabled = !(phase === 'discard' && sel != null && !over);
    $('#botinfo', el).textContent = over ? '' : phase === 'bot' ? 'thinking…' : '';
    $$('.r-card', el).forEach((b) => b.onclick = () => { if (phase !== 'discard' || over) return; const id = Number(b.dataset.id); sel = sel === id ? null : id; render(); });
  }
  const sortKey = (c) => (c.pj ? 999 : R_SUITS.indexOf(c.s) * 20 + c.r);
  $('#stock', el).onclick = () => { if (phase !== 'draw' || over) return; me.push(draw('stock')); phase = 'discard'; say('Tap a card to choose it, then Discard (or Declare if your hand is complete).'); render(); };
  $('#pile', el).onclick = () => { if (phase !== 'draw' || over || !pile.length) return; me.push(draw('pile')); phase = 'discard'; say('Tap a card to choose it, then Discard (or Declare if your hand is complete).'); render(); };
  $('#sort', el).onclick = () => { order = 'suit'; render(); };
  $('#grp', el).onclick = () => { order = 'group'; render(); };
  $('#restart', el).onclick = () => deal();
  $('#discard', el).onclick = () => {
    const i = me.findIndex((c) => c.id === sel); if (i < 0) return;
    pile.push(me.splice(i, 1)[0]); sel = null; phase = 'bot'; say(''); render();
    setTimeout(botTurn, 700);
  };
  $('#declare', el).onclick = () => {
    const i = me.findIndex((c) => c.id === sel); if (i < 0) return;
    const rest = me.filter((c) => c.id !== sel), r = rummyBest(rest, wild);
    if (!r.valid) { toast(r.k & 1 ? 'Not yet: every card must be in a sequence or set, with at least 2 sequences.' : 'Not yet: you need a pure sequence (no joker).', 'err'); return; }
    pile.push(me.splice(i, 1)[0]); sel = null; finish('me');
  };
  function finish(winner) {
    over = true; phase = 'over'; order = 'group';
    const loserPts = rummyBest(winner === 'me' ? bot : me, wild).points;
    render();
    if (winner === 'me') say(`🎉 <b>Rummy! You win.</b> The computer had ${loserPts} points left. <button class="btn small primary" id="again">Play again</button>`);
    else {
      const best = rummyBest(bot, wild);
      say(`🤖 The computer declared: ${best.groups.map((g) => g.idx.map((i) => cardLabel(bot[i])).join(' ')).join(' · ')}<br>You had ${loserPts} points. <button class="btn small primary" id="again">Play again</button>`);
    }
    $('#again', el).onclick = deal;
  }
  const cardLabel = (c) => (c.pj ? '🃏' : `${{ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }[c.r] || c.r}${{ S: '♠', H: '♥', D: '♦', C: '♣' }[c.s]}`);
  function bestDiscard(hand) {
    let best = null;
    hand.forEach((c, i) => {
      const rest = hand.filter((_, j) => j !== i), r = rummyBest(rest, wild);
      const isJ = c.pj || c.r === wild;
      const s = r.score + (isJ ? 25 : 0) - rPts(c) * 0.05 + Math.random() * 0.5;
      if (!best || s < best.s) best = { i, s, valid: r.valid };
    });
    return best;
  }
  async function botTurn() {
    if (dead || over) return;
    render(); await wait(600);
    const top = pile[pile.length - 1];
    const now = rummyBest(bot, wild).score;
    const withTop = bestDiscard([...bot, top]);
    const takePile = top && (top.pj || top.r === wild || withTop.s < now - 3) && Math.random() > 0.1;
    bot.push(draw(takePile ? 'pile' : 'stock'));
    say(`🤖 The computer drew from the ${takePile ? 'open pile' : 'deck'}.`); render(); await wait(700);
    if (dead || over) return;
    const d = bestDiscard(bot);
    const card = bot.splice(d.i, 1)[0];
    pile.push(card);
    if (d.valid) return finish('bot');
    phase = 'draw'; say(`🤖 The computer discarded ${cardLabel(card)}. Your turn: draw a card.`); render();
  }
  deal();
  return () => { dead = true; };
};
