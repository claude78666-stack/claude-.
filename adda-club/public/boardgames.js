/* Ludo and Gin Rummy against the computer. Free play: no chips, nothing on the server. */
const FunGames = {};
Object.assign(GAME_COLORS, { ludo: ['#ef4444', '#3b82f6'], gin: ['#9333ea', '#f43f5e'] });
Object.assign(GAME_ICONS, { ludo: '🎲', gin: '♥️' });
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

// ======================= GIN RUMMY (1 vs computer) =======================
// 10 cards each. Draw from the stock or the discard pile, then discard. Melds: 3–4 of a kind, or runs of 3+
// in one suit (Ace is low). Knock with 10 or less deadwood; gin is 0. Play to 100.
Object.assign(GAME_COLORS, { gin: ['#9333ea', '#f43f5e'] });
Object.assign(GAME_ICONS, { gin: '♥️' });
const G_SUITS = 'SHDC';
const gVal = (c) => Math.min(c.r, 10); // A = 1, faces = 10
const gView = (c) => ({ r: c.r === 1 ? 14 : c.r, s: c.s }); // cardHtml shows 14 as A
const gLabel = (c) => `${{ 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }[c.r] || c.r}${{ S: '♠', H: '♥', D: '♦', C: '♣' }[c.s]}`;
function ginDeck() {
  const d = [];
  for (const s of G_SUITS) for (let r = 1; r <= 13; r++) d.push({ id: s + r, r, s });
  return shuffleArr(d);
}
// Every possible meld in a hand, as index lists.
function ginMelds(hand) {
  const out = [];
  const combos = (arr, k, from = 0, cur = []) => { if (cur.length === k) { out.push(cur.slice()); return; } for (let i = from; i < arr.length; i++) { cur.push(arr[i]); combos(arr, k, i + 1, cur); cur.pop(); } };
  const byR = {}; hand.forEach((c, i) => (byR[c.r] ||= []).push(i));
  for (const idx of Object.values(byR)) { if (idx.length >= 3) combos(idx, 3); if (idx.length === 4) out.push(idx.slice()); }
  for (const s of G_SUITS) {
    const at = {}; hand.forEach((c, i) => { if (c.s === s) at[c.r] = i; });
    for (let a = 1; a <= 11; a++) for (let b = a + 2; b <= 13; b++) {
      const run = []; for (let r = a; r <= b; r++) { if (at[r] == null) { run.length = 0; break; } run.push(at[r]); }
      if (run.length) out.push(run);
    }
  }
  return out;
}
// The arrangement with the least deadwood: { deadwood, melds: [[idx]], loose: [idx] }.
function ginBest(hand) {
  const n = hand.length, melds = ginMelds(hand).map((idx) => ({ idx, mask: idx.reduce((m, i) => m | (1 << i), 0) }));
  const memo = new Map();
  const g = (mask) => {
    if (!mask) return { d: 0, pick: null };
    if (memo.has(mask)) return memo.get(mask);
    let b = 0; while (!(mask & (1 << b))) b++;
    let best = { d: gVal(hand[b]) + g(mask & ~(1 << b)).d, pick: { loose: b } };
    for (const m of melds) {
      if (!(m.mask & (1 << b)) || (m.mask & mask) !== m.mask) continue;
      const d = g(mask & ~m.mask).d;
      if (d < best.d) best = { d, pick: { meld: m } };
    }
    memo.set(mask, best); return best;
  };
  const full = (1 << n) - 1, res = { deadwood: g(full).d, melds: [], loose: [] };
  for (let mask = full; mask;) {
    const { pick } = g(mask);
    if (pick.meld) { res.melds.push(pick.meld.idx.slice()); mask &= ~pick.meld.mask; } else { res.loose.push(pick.loose); mask &= ~(1 << pick.loose); }
  }
  return res;
}
// Lay the defender's loose cards off on the knocker's melds (repeats, since a run keeps growing).
function ginLayoff(knockerMelds, loose) {
  const melds = knockerMelds.map((m) => m.slice()), left = loose.slice(), laid = [];
  for (let changed = true; changed;) {
    changed = false;
    for (const c of left.slice()) {
      for (const m of melds) {
        const isSet = m.every((x) => x.r === m[0].r);
        const fits = isSet ? m.length < 4 && c.r === m[0].r
          : c.s === m[0].s && (c.r === Math.min(...m.map((x) => x.r)) - 1 || c.r === Math.max(...m.map((x) => x.r)) + 1);
        if (fits) { m.push(c); left.splice(left.indexOf(c), 1); laid.push(c); changed = true; break; }
      }
    }
  }
  return { left, laid, deadwood: left.reduce((a, c) => a + gVal(c), 0) };
}
// Points for one hand. kind: 'knock' | 'gin'. Returns who scores and how much.
function ginScore(kind, knockerDw, defenderDw) {
  if (kind === 'gin') return { to: 'knocker', pts: 25 + defenderDw, undercut: false };
  if (defenderDw <= knockerDw) return { to: 'defender', pts: knockerDw - defenderDw + 25, undercut: true };
  return { to: 'knocker', pts: defenderDw - knockerDw, undercut: false };
}

FunGames.gin = (el) => {
  let dead = false, stock, pile, me, bot, phase, sel = null, takenId = null, score = { me: 0, bot: 0 }, starter = 0, over = false, reveal = null;
  const TARGET = 100;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms * (window.ginSpeed || 1)));
  const cHtml = (c, extra = '') => cardHtml(gView(c)).replace('class="pcard', `class="pcard ${extra}`);
  el.innerHTML = `<div class="rummy gin">
    <div class="r-top"><div class="r-bot"><b>🤖 Computer</b> <span class="muted" id="botinfo"></span><div class="r-backs" id="backs"></div></div>
      <div class="gin-score" id="gscore"></div></div>
    <div class="r-table"><button class="r-stock" id="stock"><span class="pcard back"></span><small id="left"></small></button><button class="r-pile" id="pile"></button><div class="r-msg" id="msg"></div></div>
    <div class="r-hand" id="hand"></div>
    <div class="row r-acts"><span class="gin-dw" id="dw"></span><span style="flex:1"></span>
      <button class="btn" id="discard" disabled>Discard</button><button class="btn" id="knock" disabled>Knock</button><button class="btn primary" id="gin" disabled>Gin!</button><button class="btn small" id="restart">New game</button></div>
    <p class="muted" style="font-size:12px">Draw from the stock or the discard pile, then discard one card. Melds are 3 or 4 of a kind, or 3+ in a row of one suit (Ace is low). Unmatched cards are <b>deadwood</b> (face cards 10, Ace 1). Knock when your deadwood is 10 or less; the computer can lay cards off on your melds. Gin (no deadwood) scores 25 bonus. First to ${TARGET} wins.</p></div>`;
  const say = (t) => { $('#msg', el).innerHTML = t; };
  function deal() {
    stock = ginDeck(); me = stock.splice(0, 10); bot = stock.splice(0, 10); pile = [stock.shift()];
    sel = null; takenId = null; over = false; reveal = null;
    if (starter === 0) { phase = 'draw'; say('Your turn: draw from the stock or the discard pile.'); render(); } else { phase = 'bot'; render(); setTimeout(botTurn, 600); }
    starter = 1 - starter;
  }
  function newGame() { score = { me: 0, bot: 0 }; starter = 0; deal(); }
  const sortKey = (c) => G_SUITS.indexOf(c.s) * 20 + c.r;
  // The deadwood you'd have after discarding the selected card (11 cards in hand).
  const afterDiscard = () => (sel == null || me.length !== 11 ? null : ginBest(me.filter((c) => c.id !== sel)).deadwood);
  function groupsHtml(hand, opts = {}) {
    const best = ginBest(hand), sortIdx = (idx) => idx.slice().sort((a, b) => sortKey(hand[a]) - sortKey(hand[b]));
    const rows = [...best.melds.map((m) => ({ idx: sortIdx(m), label: hand[m[0]].r === hand[m[1]].r ? 'Set' : 'Run', meld: true })),
      ...(best.loose.length ? [{ idx: sortIdx(best.loose), label: `Deadwood ${best.deadwood}` }] : [])];
    return rows.map((r) => `<div class="r-group ${r.meld ? 'meld' : 'loose'}"><div class="r-cards">${r.idx.map((i) => {
      const c = hand[i], laid = opts.laid && opts.laid.some((x) => x.id === c.id);
      return opts.static ? `<span class="r-card">${cHtml(c, laid ? 'laid' : '')}</span>` : `<button class="r-card ${sel === c.id ? 'sel' : ''} ${r.meld ? 'in-meld' : ''}" data-id="${c.id}">${cHtml(c)}</button>`;
    }).join('')}</div><small>${r.label}</small></div>`).join('');
  }
  function render() {
    $('#hand', el).innerHTML = groupsHtml(me);
    $('#backs', el).innerHTML = reveal ? `<div class="gin-reveal">${reveal}</div>` : '<span class="pcard back mini"></span>'.repeat(bot.length);
    $('#left', el).textContent = stock.length + ' left';
    $('#pile', el).innerHTML = pile.length ? cHtml(pile[pile.length - 1]) : '<span class="pcard empty"></span>';
    $('#gscore', el).innerHTML = `<b>You ${score.me}</b> · Computer ${score.bot}<small>to ${TARGET}</small>`;
    const myTurn = !over && phase === 'draw';
    $('#stock', el).disabled = $('#pile', el).disabled = !myTurn;
    const dwNow = ginBest(me).deadwood, dwAfter = afterDiscard();
    $('#dw', el).innerHTML = me.length === 11 ? (dwAfter == null ? `Pick a card to discard` : `Deadwood after discard: <b>${dwAfter}</b>`) : `Deadwood: <b>${dwNow}</b>`;
    const canAct = phase === 'discard' && sel != null && !over && sel !== takenId;
    $('#discard', el).disabled = !canAct;
    $('#knock', el).disabled = !canAct || dwAfter == null || dwAfter > 10 || dwAfter === 0;
    $('#gin', el).disabled = !canAct || dwAfter !== 0;
    $('#botinfo', el).textContent = over ? '' : phase === 'bot' ? 'thinking…' : '';
    $$('.r-card[data-id]', el).forEach((b) => b.onclick = () => { if (phase !== 'discard' || over) return; sel = sel === b.dataset.id ? null : b.dataset.id; render(); });
  }
  function draw(from) {
    return from === 'pile' ? pile.pop() : stock.shift();
  }
  // Only 2 cards left in the stock: nobody wins the hand.
  function stockDone() {
    if (stock.length > 2) return false;
    over = true; phase = 'over';
    reveal = groupsHtml(bot, { static: true }); render();
    say(`The stock ran out: no score this hand. <button class="btn small primary" id="again">Next hand</button>`);
    $('#again', el).onclick = deal;
    return true;
  }
  $('#stock', el).onclick = () => { if (phase !== 'draw' || over) return; if (stockDone()) return; me.push(draw('stock')); takenId = null; phase = 'discard'; say('Tap a card to pick it, then Discard, Knock or Gin.'); render(); };
  $('#pile', el).onclick = () => { if (phase !== 'draw' || over || !pile.length) return; const c = draw('pile'); me.push(c); takenId = c.id; phase = 'discard'; say("Tap a card to pick it, then Discard, Knock or Gin. (You can't throw back the card you just took.)"); render(); };
  $('#restart', el).onclick = () => newGame();
  const takeSel = () => { const i = me.findIndex((c) => c.id === sel); return i < 0 ? null : me.splice(i, 1)[0]; };
  $('#discard', el).onclick = () => {
    if (sel === takenId) return toast("You can't throw back the card you just took", 'err');
    const c = takeSel(); if (!c) return;
    pile.push(c); sel = null; phase = 'bot'; say(''); render();
    setTimeout(botTurn, 700);
  };
  $('#knock', el).onclick = () => { if (sel === takenId) return; const c = takeSel(); if (!c) return; pile.push(c); sel = null; settle('me', 'knock'); };
  $('#gin', el).onclick = () => { if (sel === takenId) return; const c = takeSel(); if (!c) return; pile.push(c); sel = null; settle('me', 'gin'); };
  // A hand ends: the defender lays off (not after gin) and the points go to whoever earned them.
  function settle(knocker, kind) {
    over = true; phase = 'over';
    const kHand = knocker === 'me' ? me : bot, dHand = knocker === 'me' ? bot : me;
    const kb = ginBest(kHand), db = ginBest(dHand);
    const kMelds = kb.melds.map((m) => m.map((i) => kHand[i]));
    const lay = kind === 'gin' ? { left: db.loose.map((i) => dHand[i]), laid: [], deadwood: db.deadwood } : ginLayoff(kMelds, db.loose.map((i) => dHand[i]));
    const r = ginScore(kind, kb.deadwood, lay.deadwood);
    const winner = r.to === 'knocker' ? knocker : knocker === 'me' ? 'bot' : 'me';
    score[winner] += r.pts;
    reveal = groupsHtml(bot, { static: true, laid: knocker === 'me' ? lay.laid : [] });
    render();
    if (knocker === 'bot') $('#hand', el).innerHTML = groupsHtml(me, { static: true, laid: lay.laid });
    const who = knocker === 'me' ? 'You' : 'The computer';
    const laidTxt = lay.laid.length ? ` ${knocker === 'me' ? 'The computer' : 'You'} laid off ${lay.laid.map(gLabel).join(' ')}.` : '';
    const what = kind === 'gin' ? `🎯 ${who} went <b>gin</b>!` : r.undercut ? `😮 ${who} knocked with ${kb.deadwood}, but got <b>undercut</b> (${lay.deadwood}).` : `✊ ${who} knocked with ${kb.deadwood} vs ${lay.deadwood}.`;
    const gameOver = score.me >= TARGET || score.bot >= TARGET;
    say(`${what}${laidTxt} <b>${winner === 'me' ? 'You' : 'Computer'} +${r.pts}</b>${gameOver ? `<br>${score.me >= TARGET ? '🏆 <b>You win the game!</b>' : '🤖 <b>The computer wins the game.</b>'}` : ''}
      <button class="btn small primary" id="again">${gameOver ? 'Play again' : 'Next hand'}</button>`);
    $('#again', el).onclick = gameOver ? newGame : deal;
    return r;
  }
  // The bot's discard: the card whose removal leaves the least deadwood; ties go to the least useful card.
  function botDiscard(hand, keepId) {
    let best = null;
    hand.forEach((c, i) => {
      if (c.id === keepId) return;
      const dw = ginBest(hand.filter((_, j) => j !== i)).deadwood;
      const useful = hand.filter((x) => x !== c && (x.r === c.r || (x.s === c.s && Math.abs(x.r - c.r) <= 2))).length;
      const s = dw + useful * 0.6 - gVal(c) * 0.05;
      if (!best || s < best.s) best = { i, s, dw };
    });
    return best;
  }
  async function botTurn() {
    if (dead || over) return;
    render(); await wait(600);
    if (dead || over) return;
    if (stock.length <= 2) { stockDone(); return; }
    const top = pile[pile.length - 1];
    const now = ginBest(bot).deadwood;
    const withTop = top ? botDiscard([...bot, top], top.id) : null;
    const takePile = withTop && withTop.dw < now;
    const c = draw(takePile ? 'pile' : 'stock'); bot.push(c);
    say(`🤖 The computer took ${takePile ? `${gLabel(c)} from the discard pile` : 'from the stock'}.`); render(); await wait(700);
    if (dead || over) return;
    const d = botDiscard(bot, takePile ? c.id : null);
    const out = bot.splice(d.i, 1)[0]; pile.push(out);
    if (d.dw === 0) return settle('bot', 'gin');
    const waitForGin = d.dw <= 3 && stock.length > 14 && Math.random() < 0.5;
    if (d.dw <= 10 && !waitForGin) return settle('bot', 'knock');
    phase = 'draw'; say(`🤖 The computer discarded ${gLabel(out)}. Your turn: draw a card.`); render();
  }
  newGame();
  return () => { dead = true; };
};
window.GinRules = { ginMelds, ginBest, ginLayoff, ginScore };
