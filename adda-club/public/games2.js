/* More house games (free chips). Uses the helpers from games.js. */
Object.assign(GAME_COLORS, {
  baccarat: ['#b91c1c', '#f59e0b'], holdem: ['#047857', '#22c55e'], videopoker: ['#1d4ed8', '#8b5cf6'], sicbo: ['#be123c', '#f97316'],
  carroulette: ['#0ea5e9', '#22c55e'], zoo: ['#16a34a', '#facc15'], fishing: ['#0284c7', '#06b6d4'], scratch: ['#a1a1aa', '#facc15'],
  gems: ['#7c3aed', '#06b6d4'], lucky777: ['#dc2626', '#facc15'], tower: ['#4f46e5', '#ec4899'], penalty: ['#15803d', '#84cc16'], homerun: ['#1e3a8a', '#dc2626'],
  ludo: ['#ef4444', '#3b82f6'], gin: ['#9333ea', '#f43f5e'], spades: ['#0f766e', '#1e3a8a'],
});
Object.assign(GAME_ICONS, {
  baccarat: '🎴', holdem: '♣️', videopoker: '🂡', sicbo: '🎲', carroulette: '🚗', zoo: '🦁', fishing: '🎣', scratch: '🎟️',
  gems: '💎', lucky777: '7️⃣', tower: '🗼', penalty: '⚽', homerun: '⚾', ludo: '🎲', gin: '♥️', spades: '♠️',
});
const M2 = () => App.gameMeta.more;
// one row of choice buttons; returns a getter for the current choice
function choices(el, name, list, sel) {
  let cur = sel ?? list[0][0];
  const html = `<div class="choice-row" data-group="${name}">${list.map(([v, l]) => `<button class="btn ${v === cur ? 'sel' : ''}" data-v="${esc(String(v))}">${l}</button>`).join('')}</div>`;
  const wire = () => $$(`[data-group="${name}"] [data-v]`, el).forEach((b) => b.onclick = () => { cur = b.dataset.v; $$(`[data-group="${name}"] [data-v]`, el).forEach((x) => x.classList.toggle('sel', x === b)); });
  return { html, wire, get: () => cur };
}
const DICE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
async function busy(btn, fn) { btn.disabled = true; try { await fn(); } finally { btn.disabled = false; } }

// ---------- Baccarat ----------
GameUIs.baccarat = (el) => {
  const c = choices(el, 'pick', [['player', '👤 Player 2x'], ['banker', '🏦 Banker 1.95x'], ['tie', '🤝 Tie 9x']]);
  el.innerHTML = layout(`${betInput()}<div><label>Bet on</label>${c.html}</div><button class="btn primary big" id="go">Deal</button>
    <p class="muted" style="font-size:13px">Closest to 9 wins. 10s and faces count 0, Ace counts 1. On a tie, Player and Banker bets come back.</p>`,
  `<div class="bac"><div><div class="hand-label">👤 Player <b id="pt"></b></div><div id="ph">${cardHtml()}${cardHtml()}</div></div>
   <div><div class="hand-label">🏦 Banker <b id="bt"></b></div><div id="bh">${cardHtml()}${cardHtml()}</div></div></div>
   <div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    const r = await play('baccarat', { bet: getBet(el), pick: c.get() }); const d = r.detail;
    $('#ph', el).innerHTML = ''; $('#bh', el).innerHTML = ''; $('#pt', el).textContent = ''; $('#bt', el).textContent = ''; $('#res', el).innerHTML = '';
    for (let i = 0; i < 2; i++) { $('#ph', el).insertAdjacentHTML('beforeend', cardHtml(d.player[i])); await sleep(220); $('#bh', el).insertAdjacentHTML('beforeend', cardHtml(d.banker[i])); await sleep(220); }
    if (d.player[2]) { await sleep(300); $('#ph', el).insertAdjacentHTML('beforeend', cardHtml(d.player[2])); }
    if (d.banker[2]) { await sleep(300); $('#bh', el).insertAdjacentHTML('beforeend', cardHtml(d.banker[2])); }
    $('#pt', el).textContent = d.playerTotal; $('#bt', el).textContent = d.bankerTotal;
    $('#res', el).innerHTML = `${{ player: '👤 Player', banker: '🏦 Banker', tie: '🤝 Tie' }[d.outcome]} wins! ` + resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  }));
};

// ---------- Sic Bo ----------
GameUIs.sicbo = (el) => {
  const m = M2().sicbo;
  const totals = Object.entries(m.totals).map(([t, x]) => [`t${t}`, `${t}<small>${x}x</small>`]);
  const c = choices(el, 'pick', [['small', 'Small 4–10<small>2x</small>'], ['big', 'Big 11–17<small>2x</small>'], ['odd', 'Odd<small>2x</small>'], ['even', 'Even<small>2x</small>'], ['triple', 'Any triple<small>' + m.triple + 'x</small>'], ...totals], 'big');
  el.innerHTML = layout(`${betInput()}<div><label>Your bet</label><div class="sicbo-picks">${c.html}</div></div><button class="btn primary big" id="go">Roll</button>
    <p class="muted" style="font-size:13px">Big, Small, Odd and Even lose on any triple.</p>`,
  `<div class="row"><span class="dice-face" data-d>⚀</span><span class="dice-face" data-d>⚀</span><span class="dice-face" data-d>⚀</span></div><div class="bigmult" id="sum" style="font-size:48px">–</div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    const r = await play('sicbo', { bet: getBet(el), pick: c.get() }); const ds = $$('[data-d]', el);
    for (let i = 0; i < 10; i++) { ds.forEach((d, k) => { d.textContent = DICE[1 + ((i + k * 2) % 6)]; }); await sleep(55); }
    ds.forEach((d, k) => { d.textContent = DICE[r.detail.dice[k]]; });
    $('#sum', el).textContent = r.detail.sum + (r.detail.triple ? ' · triple!' : '');
    $('#res', el).innerHTML = resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  }));
};

// ---------- ring games (Car Roulette, Zoo Roulette): a light runs round a ring and stops ----------
function ringHtml(icons) { // 16 cells round the edge of a 5x5 grid
  const pos = []; for (let x = 0; x < 5; x++) pos.push([0, x]); for (let y = 1; y < 5; y++) pos.push([y, 4]); for (let x = 3; x >= 0; x--) pos.push([4, x]); for (let y = 3; y >= 1; y--) pos.push([y, 0]);
  return `<div class="ring5">${pos.map(([r, c], i) => `<div class="rcell5" data-i="${i}" style="grid-row:${r + 1};grid-column:${c + 1}">${icons[i % icons.length]}</div>`).join('')}<div class="ring-center" id="center">?</div></div>`;
}
async function runRing(el, icons, hitIcon) {
  const cells = $$('.rcell5', el);
  const targets = cells.map((c, i) => i).filter((i) => icons[i % icons.length] === hitIcon);
  const target = targets[Math.floor(Math.random() * targets.length)];
  const start = Number(el.dataset.ringAt || 0), steps = 32 + ((target - start + 32) % 16);
  for (let s = 1; s <= steps; s++) {
    cells.forEach((c) => c.classList.remove('lit'));
    cells[(start + s) % 16].classList.add('lit');
    await sleep(30 + Math.pow(s / steps, 3) * 220);
  }
  el.dataset.ringAt = target; cells[target].classList.add('won');
  setTimeout(() => cells[target]?.classList.remove('won'), 1600);
}
GameUIs.carroulette = (el) => {
  const cars = M2().cars;
  const c = choices(el, 'pick', cars.map((x) => [x.id, `${x.icon}<small>${x.m}x</small>`]));
  const ring = ['🚗', '🚙', '🚕', '🚐', '🛻', '🚗', '🚙', '🏎️', '🚕', '🚐', '🚓', '🚗', '🚙', '🏍️', '🚕', '🚐'];
  el.innerHTML = layout(`${betInput()}<div><label>Pick a car</label><div class="pick-grid">${c.html}</div></div><button class="btn primary big" id="go">Spin</button>
    <p class="muted" style="font-size:13px">Everyday cars pay 5x, the pickup and police car 10x, the racer and superbike 65x.</p>`,
  `${ringHtml(ring)}<div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    const r = await play('carroulette', { bet: getBet(el), pick: c.get() });
    $('#center', el).textContent = '🏁'; $('#res', el).innerHTML = '';
    await runRing(el, ring, r.detail.icon);
    $('#center', el).textContent = r.detail.icon; $('#res', el).innerHTML = resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  }));
};
GameUIs.zoo = (el) => {
  const z = M2().zoo;
  const c = choices(el, 'pick', [['beasts', `🦁🐼 Beasts<small>${z.group}x</small>`], ['birds', `🦅🦚 Birds<small>${z.group}x</small>`], ...z.animals.map((a) => [a.id, `${a.icon}<small>${a.mult}x</small>`])], 'beasts');
  const ring = ['🐰', '🐦', '🐒', '🕊️', '🐰', '🐦', '🐼', '🦚', '🐰', '🐦', '🦁', '🦅', '🐒', '🕊️', '🦈', '🐦'];
  el.innerHTML = layout(`${betInput()}<div><label>Back a group or an animal</label><div class="pick-grid zoo-picks">${c.html}</div></div><button class="btn primary big" id="go">Spin</button>
    <p class="muted" style="font-size:13px">The golden shark 🦈 only pays shark bets.</p>`,
  `${ringHtml(ring)}<div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    const r = await play('zoo', { bet: getBet(el), pick: c.get() });
    $('#center', el).textContent = '🎪'; $('#res', el).innerHTML = '';
    await runRing(el, ring, r.detail.icon);
    $('#center', el).textContent = r.detail.icon; $('#res', el).innerHTML = resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  }));
};

// ---------- Lucky Fishing ----------
GameUIs.fishing = (el) => {
  const f = M2().fish;
  const c = choices(el, 'water', [['calm', '🏞️ Calm water'], ['deep', '🌊 Deep sea']]);
  const table = (w) => f[w].map((x) => `<span>${x.icon} ${x.name}</span><span>${x.m}x</span><span></span>`).join('');
  el.innerHTML = layout(`${betInput()}<div><label>Where to fish</label>${c.html}</div><button class="btn primary big" id="go">🎣 Cast</button><div class="paytable" id="pt">${table('calm')}</div>`,
  `<div class="pond" id="pond"><div class="bobber" id="bob">🎣</div><div class="catch" id="catch"></div><span class="fish-swim">🐟</span><span class="fish-swim f2">🐠</span><span class="fish-swim f3">🐡</span></div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  $$('[data-group="water"] [data-v]', el).forEach((b) => b.addEventListener('click', () => { $('#pt', el).innerHTML = table(b.dataset.v); $('#pond', el).classList.toggle('deep', b.dataset.v === 'deep'); }));
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#catch', el).className = 'catch'; $('#catch', el).textContent = ''; $('#res', el).innerHTML = '';
    $('#bob', el).classList.add('cast');
    const r = await play('fishing', { bet: getBet(el), water: c.get() });
    await sleep(1300); $('#bob', el).classList.remove('cast');
    $('#catch', el).textContent = r.detail.catch.icon; $('#catch', el).classList.add('up');
    $('#res', el).innerHTML = `${r.detail.catch.icon} ${esc(r.detail.catch.name)}! ` + resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  }));
};

// ---------- Scratch Card ----------
GameUIs.scratch = (el) => {
  el.innerHTML = layout(`${betInput()}<button class="btn primary big" id="go">Buy a card</button><button class="btn big hidden" id="all">Scratch all</button>
    <div class="paytable">${M2().scratch.map(([s, m]) => `<span>${s}${s}${s}</span><span>${m}x</span><span></span>`).join('')}</div>`,
  `<div class="scratch-card" id="card">${'<div class="sc-cell"><span></span></div>'.repeat(9)}</div><div class="muted" id="hint">Buy a card, then tap each box to scratch it.</div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  let last = null;
  const done = () => { if (!last) return; $('#res', el).innerHTML = (last.detail.win ? `Three ${last.detail.win}! ` : 'No match this time. ') + resultHtml(last); $('#fair', el).innerHTML = fairHtml(last.proof); $('#all', el).classList.add('hidden'); $$('.sc-cell', el).forEach((x) => x.classList.toggle('hit', x.textContent === last.detail.win)); last = null; };
  const scratchCell = (cell) => { if (!cell.classList.contains('covered')) return; cell.classList.remove('covered'); if (!$$('.sc-cell.covered', el).length) done(); };
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    if (last) done();
    const r = await play('scratch', { bet: getBet(el) }); last = r;
    $('#card', el).innerHTML = r.detail.cells.map((s) => `<div class="sc-cell covered">${s}</div>`).join('');
    $('#res', el).innerHTML = ''; $('#fair', el).innerHTML = ''; $('#all', el).classList.remove('hidden');
    $$('.sc-cell', el).forEach((cell) => { cell.onclick = () => scratchCell(cell); cell.onpointerenter = (e) => { if (e.buttons) scratchCell(cell); }; });
  }));
  $('#all', el).onclick = async () => { for (const cell of $$('.sc-cell.covered', el)) { scratchCell(cell); await sleep(70); } };
};

// ---------- Gem Match ----------
GameUIs.gems = (el) => {
  const t = M2().gems, names = { five: '5 of a kind', four: '4 of a kind', full: 'Full house', three: '3 of a kind', twopair: 'Two pair', pair: 'One pair', none: 'No match' };
  el.innerHTML = layout(`${betInput()}<button class="btn primary big" id="go">Play</button>
    <div class="paytable">${['five', 'four', 'full', 'three', 'twopair', 'pair'].map((k) => `<span>${names[k]}</span><span>${t[k]}x</span><span></span>`).join('')}</div>`,
  `<div class="gem-row">${'<div class="gem">❔</div>'.repeat(5)}</div><div class="hand-label" id="pat"></div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    const r = await play('gems', { bet: getBet(el) }); const slots = $$('.gem', el);
    slots.forEach((s) => { s.textContent = '❔'; s.className = 'gem'; }); $('#pat', el).textContent = '';
    const counts = r.detail.gems.reduce((m, g) => ((m[g] = (m[g] || 0) + 1), m), {});
    for (let i = 0; i < 5; i++) { await sleep(160); slots[i].textContent = r.detail.gems[i]; slots[i].classList.add('pop'); if (counts[r.detail.gems[i]] > 1) slots[i].classList.add('match'); }
    $('#pat', el).textContent = names[r.detail.pattern];
    $('#res', el).innerHTML = resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  }));
};

// ---------- Lucky 777 ----------
GameUIs.lucky777 = (el) => {
  const pt = M2().lucky7;
  el.innerHTML = layout(`${betInput()}<button class="btn primary big" id="go">Spin</button>
    <div class="paytable">${Object.entries(pt.pay).map(([s, m]) => `<span>${s}${s}${s}</span><span>${m}x</span><span></span>`).join('')}<span>7️⃣7️⃣ any</span><span>${pt.two7}x</span><span></span><span>7️⃣ any</span><span>${pt.one7}x</span><span></span></div>`,
  `<div class="slot-reels l7"><div class="reel">7️⃣</div><div class="reel">7️⃣</div><div class="reel">7️⃣</div></div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    const reels = $$('.reel', el); reels.forEach((x) => x.classList.add('spin'));
    const r = await play('lucky777', { bet: getBet(el) });
    for (let i = 0; i < 3; i++) { await sleep(380); reels[i].classList.remove('spin'); reels[i].textContent = r.detail.reels[i]; }
    $('#res', el).innerHTML = resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  }));
};

// ---------- step games: a shared mount helper ----------
function mountStep(el, game, { controls, stage, render, startBody }) {
  let st = null;
  el.innerHTML = layout(controls, stage);
  wireBet(el);
  const act = guard(async (action, body = {}) => {
    st = await stepCall(game, action, body);
    $('#res', el).innerHTML = st.done ? (st.payout ? resultHtml(st) : `<span class="lose">−${fmt(st.bet)} chips</span>`) : '';
    if (st.done) $('#fair', el).innerHTML = fairHtml(st.proof);
    render(st, act);
  });
  $('#start', el).onclick = () => { $('#fair', el).innerHTML = ''; act('start', { bet: getBet(el), ...(startBody ? startBody() : {}) }); };
  stepState().then((s) => { st = s[game] || null; render(st, act); }).catch(() => render(null, act));
  return act;
}

// ---------- Video Poker ----------
GameUIs.videopoker = (el) => {
  const pay = M2().videopoker, names = { 9: 'Royal flush', 8: 'Straight flush', 7: 'Four of a kind', 6: 'Full house', 5: 'Flush', 4: 'Straight', 3: 'Three of a kind', 2: 'Two pair', 1: 'Jacks or better' };
  let hold = new Set();
  mountStep(el, 'videopoker', {
    controls: `${betInput()}<button class="btn primary big" id="start">Deal</button><button class="btn primary big hidden" id="draw">Draw</button>
      <div class="paytable vp-table">${Object.entries(names).reverse().map(([k, n]) => `<span data-cat="${n}">${n}</span><span>${pay[k]}x</span><span></span>`).join('')}</div>`,
    stage: `<div class="vp-hand" id="hand">${cardHtml().repeat(5)}</div><div class="muted" id="tip">Tap cards to hold them, then draw.</div><div class="hand-label" id="hn"></div><div class="result" id="res"></div><div id="fair"></div>`,
    render: function render(st, act) {
      const live = st && !st.done;
      $('#start', el).classList.toggle('hidden', !!live); $('#draw', el).classList.toggle('hidden', !live);
      if (!st) return;
      if (!live) hold = new Set(st.held || []);
      $('#hand', el).innerHTML = st.hand.map((c, i) => `<div class="vp-card ${hold.has(i) ? 'held' : ''}" data-i="${i}">${cardHtml(c)}<small>${hold.has(i) ? 'HELD' : ''}</small></div>`).join('');
      $('#hn', el).textContent = st.handName;
      $$('.vp-table span', el).forEach((s) => s.classList.toggle('on', !!st.done && s.dataset.cat === st.handName));
      if (live) $$('.vp-card', el).forEach((c) => c.onclick = () => { const i = Number(c.dataset.i); hold.has(i) ? hold.delete(i) : hold.add(i); render(st, act); });
      $('#draw', el).onclick = () => act('draw', { hold: [...hold] });
      if (st.done) hold = new Set();
    },
  });
};

// ---------- Casino Hold'em ----------
GameUIs.holdem = (el) => {
  mountStep(el, 'holdem', {
    controls: `${betInput()}<button class="btn primary big" id="start">Deal (ante)</button>
      <div class="row hidden" id="acts"><button class="btn win" id="call" style="flex:1">Call (2× ante)</button><button class="btn" id="fold" style="flex:1">Fold</button></div>
      <p class="muted" style="font-size:13px">See your 2 cards and the flop, then call or fold. Dealer needs a pair of 4s or better. If not, your ante is paid and your call comes back. Ante pays 1:1, Flush 2:1, Full house 3:1, Four of a kind 10:1, Straight flush 20:1, Royal 100:1. Call pays 1:1.</p>`,
    stage: `<div class="hand-label">Dealer <b id="dh"></b></div><div id="dealer">${cardHtml()}${cardHtml()}</div>
      <div class="board" id="board">${cardHtml().repeat(5)}</div>
      <div id="you">${cardHtml()}${cardHtml()}</div><div class="hand-label">You <b id="yh"></b></div><div class="result" id="res"></div><div id="fair"></div>`,
    render(st, act) {
      const live = st && !st.done;
      $('#start', el).classList.toggle('hidden', !!live); $('#acts', el).classList.toggle('hidden', !live);
      if (!st) return;
      $('#you', el).innerHTML = st.you.map((c) => cardHtml(c)).join('');
      $('#board', el).innerHTML = st.board.map((c) => cardHtml(c)).join('') + cardHtml().repeat(5 - st.board.length);
      $('#dealer', el).innerHTML = st.dealer ? st.dealer.map((c) => cardHtml(c)).join('') : cardHtml() + cardHtml();
      $('#yh', el).textContent = st.youHand || ''; $('#dh', el).textContent = st.dealerHand ? st.dealerHand + (st.qualifies === false ? ' (doesn\'t qualify)' : '') : '';
      if (st.stage === 'folded') $('#res', el).innerHTML = `<span class="lose">Folded: −${fmt(st.bet)} chips</span>`;
      $('#call', el).onclick = () => act('call'); $('#fold', el).onclick = () => act('fold');
    },
  });
};

// ---------- Tower ----------
GameUIs.tower = (el) => {
  const c = choices(el, 'level', [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard'], ['expert', 'Expert']], 'medium');
  mountStep(el, 'tower', {
    controls: `${betInput()}<div><label>Difficulty</label>${c.html}</div><button class="btn primary big" id="start">Start climbing</button><button class="btn win big hidden" id="cash">Cash out</button><div class="muted" id="info"></div>
      <p class="muted" style="font-size:13px">Easy: 1 trap in 4 · Medium: 1 in 3 · Hard: 1 in 2 · Expert: 2 in 3.</p>`,
    stage: `<div class="tower" id="tower"></div><div class="result" id="res"></div><div id="fair"></div>`,
    startBody: () => ({ level: c.get() }),
    render(st, act) {
      c.wire();
      const live = st && !st.done;
      $('#start', el).classList.toggle('hidden', !!live); $('#cash', el).classList.toggle('hidden', !live);
      $('#cash', el).disabled = !live || !st.picks.length;
      $('#cash', el).onclick = () => act('cashout');
      const cols = st ? st.cols : 3, floors = st ? st.floors : 8, mults = st ? st.mults : [];
      let html = '';
      for (let f = floors - 1; f >= 0; f--) {
        const cur = live && f === st.picks.length;
        html += `<div class="tw-floor ${cur ? 'cur' : ''}"><span class="tw-m">${mults[f] ? mults[f] + 'x' : ''}</span>${Array.from({ length: cols }, (_, k) => {
          let cls = 'tw-tile', icon = '';
          if (st && f < st.picks.length && st.picks[f] === k) { const dead = st.lost && f === st.picks.length - 1; cls += dead ? ' trap' : ' ok'; icon = dead ? '💥' : '💎'; }
          else if (st?.done && st.traps && st.traps[f].includes(k)) { cls += ' dim'; icon = '☠️'; }
          return `<div class="${cls}" data-f="${f}" data-k="${k}">${icon}</div>`;
        }).join('')}</div>`;
      }
      $('#tower', el).innerHTML = html;
      $('#info', el).innerHTML = live && st.picks.length ? `Now ${st.currentMult}x (${fmt(Math.floor(st.bet * st.currentMult))})` : '';
      if (live) $$('.tw-floor.cur .tw-tile', el).forEach((t) => t.onclick = () => act('pick', { col: Number(t.dataset.k) }));
    },
  });
};

// ---------- Penalty Shootout ----------
GameUIs.penalty = (el) => {
  const ZONES = ['↖', '↗', '⬆', '↙', '↘'];
  mountStep(el, 'penalty', {
    controls: `${betInput()}<button class="btn primary big" id="start">Take the first kick</button><button class="btn win big hidden" id="cash">Cash out</button><div class="muted" id="info"></div>
      <p class="muted" style="font-size:13px">The keeper covers 2 of the 5 spots on each kick. Score and your win grows; miss and the round ends.</p>`,
    stage: `<div class="goal" id="goal">${ZONES.map((z, i) => `<button class="gz z${i}" data-z="${i}">${z}</button>`).join('')}<span class="keeper" id="keeper">🧤</span><span class="ball" id="ball">⚽</span></div>
      <div class="kicks" id="kicks"></div><div class="result" id="res"></div><div id="fair"></div>`,
    async render(st, act) {
      const live = st && !st.done;
      $('#start', el).classList.toggle('hidden', !!live); $('#cash', el).classList.toggle('hidden', !live);
      $('#cash', el).disabled = !live || !st.kicks.length; $('#cash', el).onclick = () => act('cashout');
      $('#kicks', el).innerHTML = st ? (st.mults || []).map((m, i) => `<span class="${i < st.kicks.length ? 'goal-ok' : st.miss && i === st.kicks.length ? 'goal-miss' : ''}">${i < st.kicks.length ? '⚽' : st.miss && i === st.kicks.length ? '❌' : '○'}<small>${m}x</small></span>`).join('') : '';
      $('#info', el).innerHTML = live ? (st.kicks.length ? `Now ${st.currentMult}x · next goal ${st.nextMult}x` : `First goal pays ${st.nextMult}x`) : '';
      const last = st?.miss || st?.kicks?.[st.kicks.length - 1];
      $$('.gz', el).forEach((b) => b.classList.remove('saved', 'scored', 'covered'));
      if (last && (st.miss || st.kicks.length)) {
        last.covered.forEach((z) => $(`.gz.z${z}`, el).classList.add('covered'));
        $(`.gz.z${last.zone}`, el).classList.add(st.miss ? 'saved' : 'scored');
      }
      $$('.gz', el).forEach((b) => b.onclick = () => live && act('shoot', { zone: Number(b.dataset.z) }));
    },
  });
};

// ---------- Home Run Derby ----------
GameUIs.homerun = (el) => {
  const swing = { bunt: '🪶 Bunt', liner: '💥 Line drive', fences: '🚀 Swing for the fences' };
  mountStep(el, 'homerun', {
    controls: `${betInput()}<button class="btn primary big" id="start">Step up to the plate</button>
      <div class="stack hidden" id="shots">${Object.keys(swing).map((k) => `<button class="btn" data-shot="${k}"></button>`).join('')}</div>
      <button class="btn win big hidden" id="cash">Cash out</button>
      <p class="muted" style="font-size:13px">Six pitches. Bunt: 1 base, 10% out · Line drive: 2 bases, 25% out · Swing for the fences: home run, 40% out. Stay alive to grow your win.</p>`,
    stage: `<div class="scoreboard"><div><small>BASES</small><b id="runs">0</b></div><div><small>WIN</small><b id="mult">–</b></div></div>
      <div class="overs" id="overs">${'<span>•</span>'.repeat(6)}</div><div class="shot-call" id="call">⚾</div><div class="result" id="res"></div><div id="fair"></div>`,
    render(st, act) {
      const live = st && !st.done;
      $('#start', el).classList.toggle('hidden', !!live); $('#shots', el).classList.toggle('hidden', !live); $('#cash', el).classList.toggle('hidden', !live);
      $('#cash', el).disabled = !live || !st.balls.length; $('#cash', el).onclick = () => act('cashout');
      if (!st) return;
      $('#runs', el).textContent = st.bases; $('#mult', el).textContent = st.currentMult ? st.currentMult + 'x' : '–';
      $('#overs', el).innerHTML = Array.from({ length: 6 }, (_, i) => { const b = st.balls[i]; return `<span class="${b ? (b.out ? 'out' : 'r' + (b.bases === 4 ? 6 : b.bases === 2 ? 4 : 1)) : ''}">${b ? (b.out ? 'K' : b.bases === 4 ? 'HR' : b.bases === 2 ? '2B' : '1B') : '•'}</span>`; }).join('');
      const b = st.balls[st.balls.length - 1];
      $('#call', el).textContent = !b ? '⚾' : b.out ? '❌ You\'re out!' : b.bases === 4 ? '🚀 HOME RUN!' : b.bases === 2 ? '💥 Double!' : '✅ Single';
      $('#call', el).className = 'shot-call ' + (b ? 'pop' : '');
      if (live) $$('[data-shot]', el).forEach((x) => { const s = st.shots[x.dataset.shot]; x.innerHTML = `${swing[x.dataset.shot]} <small>${Math.round(s.out * 100)}% out → ${s.next}x</small>`; x.onclick = () => act('shot', { shot: x.dataset.shot }); });
    },
  });
};

Object.assign(GAME_COLORS, { lucky7card: ['#b91c1c', '#7c3aed'], cards32: ['#0f766e', '#a3e635'], balloon: ['#ec4899', '#f97316'], roadcross: ['#334155', '#facc15'] });
Object.assign(GAME_ICONS, { lucky7card: '🃏', cards32: '🎴', balloon: '🎈', roadcross: '🐔' });

// ---------- Lucky 7 Card ----------
GameUIs.lucky7card = (el) => {
  const m = M2().lucky7card;
  const c = choices(el, 'pick', [['low', `A–6 Low<small>${m.low}x</small>`], ['seven', `Lucky 7<small>${m.seven}x</small>`], ['high', `8–K High<small>${m.high}x</small>`],
    ['red', `♥♦ Red<small>${m.red}x</small>`], ['black', `♠♣ Black<small>${m.black}x</small>`]], 'high');
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  el.innerHTML = layout(`${betInput()}<div><label>Your bet</label>${c.html}</div><button class="btn primary big" id="go">Draw a card</button>
    <p class="muted" style="font-size:13px">One card from a fresh deck. Ace counts as 1. Low is A–6, High is 8–K. A 7 loses Low and High bets.</p>`,
  `<div class="l7-card" id="card">${cardHtml()}</div>
   <div class="l7-scale">${RANKS.map((r, i) => `<span class="${i < 6 ? 'lo' : i === 6 ? 'sev' : 'hi'}" data-v="${i + 1}">${r}</span>`).join('')}</div>
   <div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#res', el).innerHTML = ''; $$('.l7-scale span', el).forEach((s) => s.classList.remove('on'));
    const r = await play('lucky7card', { bet: getBet(el), pick: c.get() }); const d = r.detail;
    for (let i = 0; i < 8; i++) { $('#card', el).innerHTML = cardHtml({ r: 2 + ((i * 5) % 13), s: 'SHDC'[i % 4] }); await sleep(60); }
    $('#card', el).innerHTML = cardHtml(d.card); $('#card', el).classList.remove('pop'); void el.offsetWidth; $('#card', el).classList.add('pop');
    $(`.l7-scale [data-v="${d.value}"]`, el).classList.add('on');
    $('#res', el).innerHTML = `${{ low: '⬇️ Low', seven: '🍀 Lucky 7!', high: '⬆️ High' }[d.band]} · ${d.colour === 'red' ? '♥ red' : '♠ black'} — ` + resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  }));
};

// ---------- 32 Cards ----------
GameUIs.cards32 = (el) => {
  const P = M2().cards32;
  let pick = 'D';
  el.innerHTML = layout(`${betInput()}<div><label>Back a player</label><div class="c32-picks">${P.map((p) => `<button class="btn ${p.id === pick ? 'sel' : ''}" data-p="${p.id}">Player ${p.id}<small>starts on ${p.base} · ${p.mult}x</small></button>`).join('')}</div></div>
    <button class="btn primary big" id="go">Deal</button>
    <p class="muted" style="font-size:13px">32 cards: 6 to King, worth 6 to 13. Each player adds one card to their points. Highest total wins; if the leaders tie, they draw again.</p>`,
  `<div class="c32-table">${P.map((p) => `<div class="c32-seat" data-seat="${p.id}"><div class="c32-head"><b>Player ${p.id}</b><span class="c32-total" data-total>${p.base}</span></div><div class="c32-cards" data-cards></div></div>`).join('')}</div>
   <div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  $$('[data-p]', el).forEach((b) => b.onclick = () => { pick = b.dataset.p; $$('[data-p]', el).forEach((x) => x.classList.toggle('sel', x === b)); $$('.c32-seat', el).forEach((s) => s.classList.toggle('mine', s.dataset.seat === pick)); });
  $$('.c32-seat', el).forEach((s) => s.classList.toggle('mine', s.dataset.seat === pick));
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#res', el).innerHTML = '';
    const r = await play('cards32', { bet: getBet(el), pick }); const d = r.detail;
    const tot = Object.fromEntries(P.map((p) => [p.id, p.base]));
    $$('.c32-seat', el).forEach((s) => { s.classList.remove('win', 'out'); $('[data-cards]', s).innerHTML = ''; $('[data-total]', s).textContent = tot[s.dataset.seat]; });
    const rounds = Math.max(...Object.values(d.draws).map((x) => x.length));
    for (let i = 0; i < rounds; i++) {
      for (const p of P) {
        const card = d.draws[p.id][i], seat = $(`[data-seat="${p.id}"]`, el);
        if (!card) { seat.classList.add('out'); continue; }
        tot[p.id] += card.v;
        $('[data-cards]', seat).insertAdjacentHTML('beforeend', cardHtml({ r: card.v, s: card.s }));
        $('[data-total]', seat).textContent = tot[p.id];
        await sleep(260);
      }
      await sleep(250);
    }
    $$('.c32-seat', el).forEach((s) => s.classList.toggle('win', s.dataset.seat === d.winner));
    $('#res', el).innerHTML = `🏆 Player ${d.winner} wins with ${d.totals[d.winner]}! ` + resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  }));
};

// A button that ignores taps while its last request is still going (no accidental double pumps).
const oneAtATime = (fn) => async (e) => { const b = e.currentTarget; if (b.disabled) return; b.disabled = true; try { await fn(); } finally { b.disabled = false; } };

// ---------- Balloon ----------
GameUIs.balloon = (el) => {
  const c = choices(el, 'level', [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']], 'medium');
  mountStep(el, 'balloon', {
    controls: `${betInput()}<div><label>Balloon</label>${c.html}</div><button class="btn primary big" id="start">Get a balloon</button>
      <button class="btn primary big hidden" id="pump">🎈 Pump</button><button class="btn win big hidden" id="cash">Cash out</button><div class="muted" id="info"></div>
      <p class="muted" style="font-size:13px">Each pump raises your win. Easy pops 1 time in 10, Medium 1 in 5, Hard 1 in 3. Cash out before it bursts!</p>`,
    stage: `<div class="balloon-stage"><div class="bl-mult" id="bl-mult">1.00x</div><div class="balloon" id="balloon"><span>🎈</span></div><div class="bl-pump">⛽</div></div>
      <div class="bl-dots" id="bl-dots"></div><div class="result" id="res"></div><div id="fair"></div>`,
    startBody: () => ({ level: c.get() }),
    render(st, act) {
      c.wire();
      const live = st && !st.done;
      $('#start', el).classList.toggle('hidden', !!live); $('#pump', el).classList.toggle('hidden', !live); $('#cash', el).classList.toggle('hidden', !live);
      $('#cash', el).disabled = !live || !st.pumps;
      $('#pump', el).onclick = oneAtATime(() => act('pump'));
      $('#cash', el).onclick = () => act('cashout');
      const b = $('#balloon', el), pumps = st ? st.pumps : 0;
      b.style.setProperty('--s', (1 + pumps * 0.09).toFixed(2));
      b.classList.toggle('popped', !!st?.popped);
      b.classList.remove('puff'); void b.offsetWidth; if (live && pumps) b.classList.add('puff');
      $('span', b).textContent = st?.popped ? '💥' : '🎈';
      $('#bl-mult', el).textContent = st?.popped ? 'POP!' : (st && pumps ? st.currentMult : 1).toFixed(2) + 'x';
      $('#bl-mult', el).classList.toggle('lose', !!st?.popped);
      $('#bl-dots', el).innerHTML = st ? Array.from({ length: st.max }, (_, i) => `<i class="${i < pumps ? 'on' : st.popped && i === pumps ? 'pop' : ''}"></i>`).join('') : '';
      $('#info', el).innerHTML = live ? (pumps ? `Now ${st.currentMult}x (${fmt(Math.floor(st.bet * st.currentMult))}) · next pump ${st.nextMult}x` : `First pump pays ${st.nextMult}x`) : '';
    },
  });
};

// ---------- Road Cross ----------
GameUIs.roadcross = (el) => {
  const c = choices(el, 'level', [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard'], ['daredevil', 'Daredevil']], 'medium');
  const CARS = ['🚗', '🚕', '🚙', '🛻', '🚌', '🏎️', '🚓', '🚚', '🚐', '🚑'];
  mountStep(el, 'roadcross', {
    controls: `${betInput()}<div><label>Traffic</label>${c.html}</div><button class="btn primary big" id="start">Start crossing</button>
      <button class="btn primary big hidden" id="hop">🐔 Hop</button><button class="btn win big hidden" id="cash">Cash out</button><div class="muted" id="info"></div>
      <p class="muted" style="font-size:13px">10 lanes. Each hop forward raises your win; get hit and the round ends. Busier traffic, bigger wins.</p>`,
    stage: `<div class="road" id="road"></div><div class="result" id="res"></div><div id="fair"></div>`,
    startBody: () => ({ level: c.get() }),
    render(st, act) {
      c.wire();
      const live = st && !st.done;
      $('#start', el).classList.toggle('hidden', !!live); $('#hop', el).classList.toggle('hidden', !live); $('#cash', el).classList.toggle('hidden', !live);
      $('#cash', el).disabled = !live || !st.lane;
      $('#hop', el).onclick = oneAtATime(() => act('hop')); $('#cash', el).onclick = () => act('cashout');
      const lanes = st ? st.lanes : 10, at = st ? st.lane : 0, mults = st ? st.mults : [];
      let html = `<div class="rd-lane goal"><span class="rd-m">🏁</span></div>`;
      for (let i = lanes; i >= 1; i--) {
        const here = st && (st.hit ? i === at + 1 : i === at);
        const passed = st && i <= at;
        html += `<div class="rd-lane ${passed ? 'done' : ''} ${here && st.hit ? 'hit' : ''}"><span class="rd-m">${mults[i - 1] ? mults[i - 1] + 'x' : ''}</span>
          <span class="rd-car" style="--d:${(1.2 + ((i * 7) % 5) * 0.35).toFixed(2)}s;--o:${-((i * 3) % 5) * 0.4}s">${CARS[i % CARS.length]}</span>
          ${here ? `<span class="rd-chick">${st.hit ? '💥' : '🐔'}</span>` : ''}</div>`;
      }
      html += `<div class="rd-lane curb">${!st || at === 0 ? '<span class="rd-chick">🐔</span>' : ''}</div>`;
      $('#road', el).innerHTML = html;
      $('#info', el).innerHTML = live ? (at ? `Now ${st.currentMult}x (${fmt(Math.floor(st.bet * st.currentMult))}) · next lane ${mults[at]}x` : `First lane pays ${mults[0]}x`) : '';
    },
  });
};

Object.assign(GAME_COLORS, { threecard: ['#0e7490', '#f43f5e'], craps: ['#166534', '#dc2626'], chuckaluck: ['#b45309', '#facc15'], bullbull: ['#9a3412', '#fbbf24'], fantan: ['#14532d', '#d97706'] });
Object.assign(GAME_ICONS, { threecard: '🃏', craps: '🎲', chuckaluck: '🎰', bullbull: '🐂', fantan: '🫘' });

// ---------- Bull Bull ----------
GameUIs.bullbull = (el) => {
  const m = M2().bullbull;
  const c = choices(el, 'pick', [['player', `👤 Player<small>${m.player}x</small>`], ['banker', `🏦 Banker<small>${m.banker}x</small>`]], 'player');
  el.innerHTML = layout(`${betInput()}<div><label>Who wins?</label>${c.html}</div><button class="btn primary big" id="go">Deal</button>
    <p class="muted" style="font-size:13px">Five cards each. Find 3 cards that add up to 10, 20 or 30 (J, Q, K, 10 count 10; A counts 1). The other two cards are your bull: their total's last digit, and 0 is <b>Bull Bull</b>, the best. Same bull? The higher top card wins.</p>`,
  `<div class="bb-side" id="bk"><div class="hand-label">🏦 Banker <b data-name></b></div><div class="bb-hand" data-hand>${cardHtml().repeat(5)}</div></div>
   <div class="result" id="res"></div>
   <div class="bb-side" id="pl"><div class="bb-hand" data-hand>${cardHtml().repeat(5)}</div><div class="hand-label">👤 Player <b data-name></b></div></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  const paint = (side, hand, three, name, won) => {
    const s = $(side, el); s.classList.toggle('won', won);
    $('[data-hand]', s).innerHTML = hand.map((x, i) => cardHtml(x).replace('class="pcard', `class="pcard${three && three.includes(i) ? ' ten' : ''}`)).join('');
    $('[data-name]', s).textContent = '· ' + name;
  };
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#res', el).innerHTML = ''; $$('.bb-side', el).forEach((s) => { s.classList.remove('won'); $('[data-name]', s).textContent = ''; $('[data-hand]', s).innerHTML = cardHtml().repeat(5); });
    const r = await play('bullbull', { bet: getBet(el), pick: c.get() }); const d = r.detail;
    for (let i = 1; i <= 5; i++) {
      $('#pl [data-hand]', el).innerHTML = d.player.slice(0, i).map((x) => cardHtml(x)).join('') + cardHtml().repeat(5 - i);
      $('#bk [data-hand]', el).innerHTML = d.banker.slice(0, i).map((x) => cardHtml(x)).join('') + cardHtml().repeat(5 - i);
      await sleep(160);
    }
    await sleep(300);
    paint('#pl', d.player, d.playerThree, d.playerName, d.outcome === 'player');
    paint('#bk', d.banker, d.bankerThree, d.bankerName, d.outcome === 'banker');
    $('#res', el).innerHTML = `🐂 ${d.outcome === 'player' ? 'Player' : 'Banker'} wins${d.playerBull === d.bankerBull ? ' on the top card' : ''} — ` + resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  }));
};

// ---------- Fan Tan ----------
GameUIs.fantan = (el) => {
  const m = M2().fantan;
  const c = choices(el, 'pick', [['n1', `1<small>${m.n1}x</small>`], ['n2', `2<small>${m.n2}x</small>`], ['n3', `3<small>${m.n3}x</small>`], ['n4', `4<small>${m.n4}x</small>`],
    ['odd', `Odd 1·3<small>${m.odd}x</small>`], ['even', `Even 2·4<small>${m.even}x</small>`], ['small', `Small 1·2<small>${m.small}x</small>`], ['big', `Big 3·4<small>${m.big}x</small>`]], 'odd');
  el.innerHTML = layout(`${betInput()}<div><label>Your bet</label>${c.html}</div><button class="btn primary big" id="go">Lift the cup</button>
    <p class="muted" style="font-size:13px">A cup covers a pile of beans. The dealer takes them away four at a time. Bet on what's left at the end: 1, 2, 3 or 4.</p>`,
  `<div class="ft-table"><div class="ft-cup" id="cup">🥣</div><div class="ft-beans" id="beans"></div></div>
   <div class="ft-count" id="count">&nbsp;</div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#res', el).innerHTML = ''; $('#beans', el).innerHTML = ''; $('#count', el).innerHTML = '&nbsp;'; $('#cup', el).classList.remove('up');
    const r = await play('fantan', { bet: getBet(el), pick: c.get() }); const d = r.detail;
    $('#beans', el).innerHTML = '<i></i>'.repeat(d.beans);
    await sleep(250); $('#cup', el).classList.add('up'); await sleep(450);
    let n = d.beans;
    while (n > 4) {
      const beans = $$('#beans i:not(.gone)', el);
      for (let k = 0; k < 4; k++) beans[beans.length - 1 - k].classList.add('gone');
      n -= 4; $('#count', el).textContent = `${n} beans left`;
      await sleep(reduced ? 20 : Math.max(60, 260 - d.beans * 2));
    }
    $$('#beans i:not(.gone)', el).forEach((b) => b.classList.add('last'));
    $('#count', el).innerHTML = `<b>${d.left}</b> left`;
    $('#res', el).innerHTML = `🫘 ${d.left} · ${d.left % 2 ? 'odd' : 'even'} · ${d.left <= 2 ? 'small' : 'big'} — ` + resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  }));
};

// ---------- Three Card Poker ----------
GameUIs.threecard = (el) => {
  mountStep(el, 'threecard', {
    controls: `${betInput()}<button class="btn primary big" id="start">Deal (Ante)</button>
      <div class="row hidden" id="acts"><button class="btn win" id="play" style="flex:1">Play (1× Ante)</button><button class="btn" id="fold" style="flex:1">Fold</button></div>
      <p class="muted" style="font-size:13px">Your bet is the Ante. Look at your 3 cards, then Play (bet one more Ante) or Fold. The dealer needs Queen-high to qualify; if not, your Ante pays 1:1 and your Play comes back. Beat a qualifying dealer and both pay 1:1.<br>
      <b>Ante Bonus</b>, win or lose: Straight 1:1 · Three of a Kind 4:1 · Straight Flush 5:1.<br>Tip: Play with Queen-6-4 or better.</p>`,
    stage: `<div class="hand-label">Dealer <b id="dh"></b></div><div id="dealer">${cardHtml().repeat(3)}</div>
      <div id="you">${cardHtml().repeat(3)}</div><div class="hand-label">You <b id="yh"></b></div><div class="result" id="res"></div><div id="fair"></div>`,
    render(st, act) {
      const live = st && !st.done;
      $('#start', el).classList.toggle('hidden', !!live); $('#acts', el).classList.toggle('hidden', !live);
      if (!st) return;
      $('#you', el).innerHTML = st.you.map((c) => cardHtml(c)).join('');
      $('#dealer', el).innerHTML = st.dealer ? st.dealer.map((c) => cardHtml(c)).join('') : cardHtml().repeat(3);
      $('#yh', el).textContent = st.youHand || '';
      $('#dh', el).textContent = st.dealerHand ? st.dealerHand + (st.qualifies === false ? " (doesn't qualify)" : '') : '';
      if (st.stage === 'folded') $('#res', el).innerHTML = `<span class="lose">Folded: −${fmt(st.bet)} chips</span>`;
      else if (st.done) $('#res', el).insertAdjacentHTML('afterbegin', `${{ win: '🎉 You beat the dealer! ', tie: '🤝 Push. ', lose: '😬 Dealer wins. ', noqualify: '🙃 Dealer doesn\'t qualify. ' }[st.outcome] || ''}${st.bonus ? `⭐ Ante Bonus ${st.bonus}:1 · ` : ''}`);
      $('#play', el).onclick = () => act('play'); $('#fold', el).onclick = () => act('fold');
    },
  });
};

// ---------- Craps ----------
GameUIs.craps = (el) => {
  const m = M2().craps;
  const c = choices(el, 'pick', [['pass', `Pass Line<small>${m.pass}x</small>`], ['dontpass', `Don't Pass<small>${m.dontpass}x</small>`], ['field', `Field<small>${m.field}x · 2 = ${m.field2}x · 12 = ${m.field12}x</small>`]], 'pass');
  el.innerHTML = layout(`${betInput()}<div><label>Your bet</label>${c.html}</div><button class="btn primary big" id="go">Roll the dice</button>
    <p class="muted" style="font-size:13px"><b>Pass Line:</b> 7 or 11 on the come-out wins, 2, 3 or 12 loses. Any other number is the point: roll it again before a 7 to win.<br>
    <b>Don't Pass:</b> the opposite. A 12 on the come-out is a push.<br><b>Field:</b> one roll. 3, 4, 9, 10, 11 win; 2 pays double, 12 triple.</p>`,
  `<div class="cr-table"><div class="cr-point" id="point">OFF</div><div class="row cr-dice"><span class="dice-face" id="d1">⚀</span><span class="dice-face" id="d2">⚀</span></div>
     <div class="cr-total" id="total">&nbsp;</div><div class="cr-log" id="log"></div></div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  const F = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#res', el).innerHTML = ''; $('#log', el).innerHTML = ''; $('#point', el).textContent = 'OFF'; $('#point', el).classList.remove('on');
    const r = await play('craps', { bet: getBet(el), pick: c.get() }); const d = r.detail;
    const rolls = d.rolls.length > 14 ? [...d.rolls.slice(0, 6), ...d.rolls.slice(-8)] : d.rolls; // very long hands are shortened on screen
    for (const [i, roll] of rolls.entries()) {
      if (!reduced) for (let k = 0; k < 5; k++) { $('#d1', el).textContent = F[1 + ((k + i) * 5) % 6]; $('#d2', el).textContent = F[1 + ((k + i) * 3) % 6]; await sleep(50); }
      $('#d1', el).textContent = F[roll[0]]; $('#d2', el).textContent = F[roll[1]];
      const t = roll[0] + roll[1];
      $('#total', el).textContent = t;
      $('#log', el).insertAdjacentHTML('beforeend', `<span class="${t === 7 ? 'seven' : t === d.point ? 'pt' : ''}">${t}</span>`);
      if (i === 0 && d.point) { $('#point', el).textContent = 'POINT ' + d.point; $('#point', el).classList.add('on'); }
      await sleep(reduced ? 60 : 380);
    }
    const head = d.pick === 'field' ? `Field: ${d.total}` : d.point ? (d.passWins ? `🎯 Hit the point ${d.point}!` : '7 out!') : d.passWins ? 'Natural on the come-out!' : 'Craps on the come-out!';
    $('#res', el).innerHTML = `${head} — ` + resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  }));
};

// ---------- Chuck-a-Luck ----------
GameUIs.chuckaluck = (el) => {
  const m = M2().chuckaluck;
  const F = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
  const c = choices(el, 'pick', [1, 2, 3, 4, 5, 6].map((n) => [String(n), `${F[n]}<small>${n}</small>`]), '6');
  el.innerHTML = layout(`${betInput()}<div><label>Your number</label>${c.html}</div><button class="btn primary big" id="go">Spin the cage</button>
    <div class="paytable"><span>1 die</span><span>${m[1]}x</span><span></span><span>2 dice</span><span>${m[2]}x</span><span></span><span>3 dice</span><span>${m[3]}x</span><span></span></div>`,
  `<div class="ck-cage" id="cage"><span class="dice-face">⚀</span><span class="dice-face">⚀</span><span class="dice-face">⚀</span></div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#res', el).innerHTML = '';
    const r = await play('chuckaluck', { bet: getBet(el), pick: Number(c.get()) }); const d = r.detail;
    const faces = $$('#cage .dice-face', el);
    $('#cage', el).classList.remove('spin'); void el.offsetWidth; $('#cage', el).classList.add('spin');
    for (let i = 0; i < 10; i++) { faces.forEach((f, k) => { f.textContent = F[1 + ((i + k * 2) * 5) % 6]; f.classList.remove('hit'); }); await sleep(70); }
    faces.forEach((f, k) => { f.textContent = F[d.dice[k]]; f.classList.toggle('hit', d.dice[k] === d.pick); });
    $('#res', el).innerHTML = `${d.hits ? `${d.hits} × ${F[d.pick]}` : `No ${F[d.pick]}`} — ` + resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  }));
};
