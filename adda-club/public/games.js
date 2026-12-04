/* House games: free chips only. Each UI mounts into an element and returns a cleanup function. */
const GameUIs = {};
// Brand colour pair for each game's tile (Playmate palette).
const GAME_COLORS = { crash: ['#ff3d8b', '#ff6a4d'], colors: ['#8b5cf6', '#ff3d8b'], teenpatti: ['#ff6a4d', '#ffb43d'], andarbahar: ['#f43f5e', '#fb923c'],
  dragontiger: ['#ef4444', '#f59e0b'], blackjack: ['#6366f1', '#38bdf8'], hilo: ['#10b981', '#38bdf8'], jhandimunda: ['#f59e0b', '#facc15'],
  sevenup: ['#ec4899', '#8b5cf6'], dice: ['#06b6d4', '#3b82f6'], keno: ['#8b5cf6', '#6366f1'], limbo: ['#14b8a6', '#22c55e'],
  coinflip: ['#eab308', '#f97316'], mines: ['#475569', '#8b5cf6'], plinko: ['#d946ef', '#ec4899'], racers: ['#22c55e', '#06b6d4'],
  wheel: ['#f97316', '#ec4899'], roulette: ['#dc2626', '#16a34a'], slots: ['#e11d48', '#f59e0b'], g2048: ['#38bdf8', '#8b5cf6'], math: ['#22c55e', '#38bdf8'], rooms: ['#ff3d8b', '#8b5cf6'] };
const gameColors = (id) => { const [a, b] = GAME_COLORS[id] || ['#ff3d8b', '#ffb43d']; return `--c1:${a};--c2:${b}`; };
const GAME_ICONS = { colors: '🎨', jhandimunda: '👑', hilo: '🔼', keno: '🔢', racers: '🏎️', crash: '🚀', teenpatti: '🃏', andarbahar: '🎴', dragontiger: '🐉', sevenup: '🎲', mines: '💣', blackjack: '♠️', roulette: '🎡', plinko: '🔻', dice: '🎯', limbo: '📈', coinflip: '🪙', wheel: '🎰', slots: '🍒', g2048: '🔢', math: '🧮' };

function layout(controls, stage) {
  return `<div class="game-wrap"><div class="card controls"><div class="stack">${controls}</div></div><div class="card stage">${stage}</div></div>`;
}
// Tournament context: when set, every bet uses the tournament stack instead of free chips.
window.TCTX = null;
function betInput(def = 100) {
  if (window.TCTX) def = TCTX.rules.minBet;
  const lbl = window.TCTX ? `Bet (cup chips, ${TCTX.rules.minBet}–${TCTX.rules.maxBet})` : 'Bet (free chips)';
  return `<div><label>${lbl}</label><div class="bet-row"><input id="bet" type="number" min="1" value="${def}">
    <button class="btn small" data-bet="half">½</button><button class="btn small" data-bet="double">2×</button></div></div>`;
}
function wireBet(el) {
  $$('[data-bet]', el).forEach((b) => b.onclick = () => {
    const i = $('#bet', el); const v = Number(i.value) || 1;
    let n = Math.max(1, Math.floor(b.dataset.bet === 'half' ? v / 2 : Math.min(v * 2, App.me?.chips || v * 2)));
    if (window.TCTX) n = Math.min(TCTX.rules.maxBet, Math.max(TCTX.rules.minBet, n));
    i.value = n;
  });
}
const withT = (body = {}) => (window.TCTX ? { ...body, tournamentId: TCTX.id } : body);
function onBalance(r) {
  if (window.TCTX) TCTX.update(r);
  else setChips(r.balance);
}
async function stepCall(game, action, body) {
  const r = await api(`/step/${game}/${action}`, { method: 'POST', body: withT(body) });
  onBalance(r);
  return r;
}
const stepState = () => api('/step' + (window.TCTX ? '?tournamentId=' + TCTX.id : ''));
const getBet = (el) => Math.floor(Number($('#bet', el).value));
async function play(game, body) {
  const r = await api('/play/' + game, { method: 'POST', body: withT(body) });
  onBalance(r);
  return r;
}
function resultHtml(r) {
  const profit = r.payout - r.bet;
  const share = profit > 0 && r.playId ? ` <button class="btn small" data-action="share" data-play="${r.playId}">📣 Share</button>` : '';
  // Win streak: 3+ wins in a row on this device gets a 🔥 badge.
  const key = r.playId || `${r.game}:${r.payout}:${r.bet}`;
  if (resultHtml.last !== key) { resultHtml.last = key; resultHtml.streak = profit > 0 ? (resultHtml.streak || 0) + 1 : profit < 0 ? 0 : resultHtml.streak || 0; if (profit > 0) window.FX && FX.smallWin(profit); }
  const streak = profit > 0 && resultHtml.streak >= 3 ? ` <span class="win-streak">🔥 ${resultHtml.streak} in a row</span>` : '';
  if (profit > 0) window.FX && FX.maybeBigWin(r);
  if (profit > 0) return `<span class="win">+${fmt(profit)} chips (${(r.payout / r.bet).toFixed(2)}x)</span>${streak}${share}`;
  if (profit === 0) return `<span class="muted">Push: bet returned</span>`;
  return `<span class="lose">−${fmt(-profit)} chips</span>`;
}
const fairHtml = (p) => p ? `<div class="fairbox">Provably fair · seed hash ${esc(p.serverSeedHash.slice(0, 16))}… · client ${esc(p.clientSeed)} · nonce ${p.nonce}</div>` : '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, 'err'); } };
// Locks the clicked button while a round plays out, so a double tap can't place two bets.
const lockGo = (fn) => guard(async (e) => {
  const b = e && e.currentTarget;
  if (b && b.disabled) return;
  if (b) b.disabled = true;
  try { await fn(e); } finally { if (b) b.disabled = false; }
});

// ---------- Teen Patti ----------
GameUIs.teenpatti = (el) => {
  el.innerHTML = layout(`${betInput()}<button class="btn primary big" id="go">Deal</button>
    <p class="muted" style="font-size:13px">Win pays 1.96x, tie returns your bet.<br>Trail › Pure sequence › Sequence › Color › Pair › High card.</p>`,
  `<div class="hand-label">Dealer</div><div id="dealer">${cardHtml()}${cardHtml()}${cardHtml()}</div><div class="hand-label" id="dh"></div>
   <div class="result" id="res"></div>
   <div id="player">${cardHtml()}${cardHtml()}${cardHtml()}</div><div class="hand-label">You <b id="ph"></b></div><div id="fair"></div>`);
  wireBet(el);
  $('#go', el).onclick = lockGo(async () => {
    $('#go', el).disabled = true;
    try {
      const r = await play('teenpatti', { bet: getBet(el) });
      const d = r.detail;
      $('#player', el).innerHTML = ''; $('#dealer', el).innerHTML = cardHtml() + cardHtml() + cardHtml(); $('#res', el).innerHTML = ''; $('#dh', el).textContent = '';
      for (const c of d.player) { $('#player', el).insertAdjacentHTML('beforeend', cardHtml(c)); await sleep(180); }
      $('#ph', el).textContent = d.playerHand;
      await sleep(400);
      $('#dealer', el).innerHTML = d.dealer.map((c) => cardHtml(c)).join('');
      $('#dh', el).textContent = d.dealerHand;
      $('#res', el).innerHTML = (d.outcome === 'win' ? '🎉 You win! ' : d.outcome === 'tie' ? '🤝 Tie. ' : '😬 Dealer wins. ') + resultHtml(r);
      $('#fair', el).innerHTML = fairHtml(r.proof);
    } finally { $('#go', el).disabled = false; }
  });
};

// ---------- Andar Bahar ----------
GameUIs.andarbahar = (el) => {
  let pick = 'andar';
  el.innerHTML = layout(`${betInput()}<div><label>Your side</label><div class="row"><button class="btn sel" data-p="andar">Andar 1.9x</button><button class="btn" data-p="bahar">Bahar 2x</button></div></div>
    <button class="btn primary big" id="go">Deal</button><p class="muted" style="font-size:13px">A joker card is shown. Cards are dealt to Andar and Bahar in turn. The side that gets a matching rank first wins.</p>`,
  `<div class="hand-label">Joker</div><div id="joker">${cardHtml()}</div>
   <div style="width:100%"><div class="hand-label">Andar</div><div id="andar" style="min-height:60px"></div><div class="hand-label">Bahar</div><div id="bahar" style="min-height:60px"></div></div>
   <div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  $$('[data-p]', el).forEach((b) => b.onclick = () => { pick = b.dataset.p; $$('[data-p]', el).forEach((x) => x.classList.toggle('sel', x === b)); });
  $('#go', el).onclick = lockGo(async () => {
    $('#go', el).disabled = true;
    try {
      const r = await play('andarbahar', { bet: getBet(el), pick });
      const d = r.detail;
      $('#joker', el).innerHTML = cardHtml(d.joker); $('#andar', el).innerHTML = ''; $('#bahar', el).innerHTML = ''; $('#res', el).innerHTML = '';
      const delay = Math.max(40, Math.min(220, 2600 / (d.andar.length + d.bahar.length)));
      for (let i = 0; i < Math.max(d.andar.length, d.bahar.length); i++) {
        if (d.andar[i]) { $('#andar', el).insertAdjacentHTML('beforeend', cardHtml(d.andar[i], true)); await sleep(delay); }
        if (d.bahar[i]) { $('#bahar', el).insertAdjacentHTML('beforeend', cardHtml(d.bahar[i], true)); await sleep(delay); }
      }
      $('#res', el).innerHTML = `${d.outcome.toUpperCase()} wins! ` + resultHtml(r);
      $('#fair', el).innerHTML = fairHtml(r.proof);
    } finally { $('#go', el).disabled = false; }
  });
};

// ---------- Dragon Tiger ----------
GameUIs.dragontiger = (el) => {
  let pick = 'dragon';
  el.innerHTML = layout(`${betInput()}<div><label>Your pick</label><div class="row"><button class="btn sel" data-p="dragon">🐉 Dragon 2x</button><button class="btn" data-p="tiger">🐯 Tiger 2x</button><button class="btn" data-p="tie">Tie 16x</button></div></div>
    <button class="btn primary big" id="go">Deal</button><p class="muted" style="font-size:13px">Ace is low, King is high. On a tie, Dragon/Tiger bets get half back.</p>`,
  `<div class="row" style="gap:40px;justify-content:center"><div><div class="hand-label">🐉 Dragon</div><div id="d">${cardHtml()}</div></div><div><div class="hand-label">🐯 Tiger</div><div id="t">${cardHtml()}</div></div></div>
   <div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  $$('[data-p]', el).forEach((b) => b.onclick = () => { pick = b.dataset.p; $$('[data-p]', el).forEach((x) => x.classList.toggle('sel', x === b)); });
  $('#go', el).onclick = lockGo(async () => {
    const r = await play('dragontiger', { bet: getBet(el), pick });
    $('#d', el).innerHTML = cardHtml(r.detail.dragon); await sleep(300); $('#t', el).innerHTML = cardHtml(r.detail.tiger);
    $('#res', el).innerHTML = `${r.detail.outcome.toUpperCase()}! ` + resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  });
};

// ---------- 7 Up 7 Down ----------
GameUIs.sevenup = (el) => {
  let pick = 'up'; const faces = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
  el.innerHTML = layout(`${betInput()}<div><label>Your pick</label><div class="row"><button class="btn" data-p="down">7 Down 2.32x</button><button class="btn" data-p="seven">Lucky 7 5.82x</button><button class="btn sel" data-p="up">7 Up 2.32x</button></div></div>
    <button class="btn primary big" id="go">Roll</button>`,
  `<div class="row"><span class="dice-face" id="d1">⚀</span><span class="dice-face" id="d2">⚀</span></div><div class="bigmult" id="sum" style="font-size:48px">–</div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  $$('[data-p]', el).forEach((b) => b.onclick = () => { pick = b.dataset.p; $$('[data-p]', el).forEach((x) => x.classList.toggle('sel', x === b)); });
  $('#go', el).onclick = lockGo(async () => {
    const r = await play('sevenup', { bet: getBet(el), pick });
    for (let i = 0; i < 8; i++) { $('#d1', el).textContent = faces[1 + (i * 5) % 6]; $('#d2', el).textContent = faces[1 + (i * 3) % 6]; await sleep(60); }
    $('#d1', el).textContent = faces[r.detail.dice[0]]; $('#d2', el).textContent = faces[r.detail.dice[1]];
    $('#sum', el).textContent = r.detail.sum;
    $('#res', el).innerHTML = resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  });
};

// ---------- Dice ----------
GameUIs.dice = (el) => {
  let mode = 'over';
  el.innerHTML = layout(`${betInput()}<div><label>Roll <span id="mode-l">over</span> <b id="tv">50</b></label><input type="range" id="target" min="2" max="98" value="50" style="width:100%"></div>
    <div class="row"><button class="btn sel" data-m="over">Over</button><button class="btn" data-m="under">Under</button></div>
    <div class="spread"><span class="muted">Win chance <b id="chance">50%</b></span><span class="muted">Pays <b id="mult">1.98x</b></span></div>
    <button class="btn primary big" id="go">Roll</button>`,
  `<div class="bigmult" id="roll">50.00</div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  const upd = () => { const t = Number($('#target', el).value); const ch = mode === 'over' ? 100 - t : t; $('#tv', el).textContent = t; $('#mode-l', el).textContent = mode; $('#chance', el).textContent = ch + '%'; $('#mult', el).textContent = (Math.floor(99 / ch * 100) / 100) + 'x'; };
  $('#target', el).oninput = upd;
  $$('[data-m]', el).forEach((b) => b.onclick = () => { mode = b.dataset.m; $$('[data-m]', el).forEach((x) => x.classList.toggle('sel', x === b)); upd(); });
  $('#go', el).onclick = lockGo(async () => {
    const r = await play('dice', { bet: getBet(el), target: Number($('#target', el).value), mode });
    $('#roll', el).textContent = r.detail.roll.toFixed(2);
    $('#roll', el).className = 'bigmult ' + (r.payout ? 'win' : 'lose');
    $('#res', el).innerHTML = resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  });
};

// ---------- Limbo ----------
GameUIs.limbo = (el) => {
  el.innerHTML = layout(`${betInput()}<div><label>Target multiplier</label><input id="target" type="number" min="1.01" step="0.01" value="2" style="width:100%"></div>
    <div class="muted">Win chance <b id="chance">49.5%</b></div><button class="btn primary big" id="go">Play</button>`,
  `<div class="bigmult" id="out">1.00x</div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  $('#target', el).oninput = () => { $('#chance', el).textContent = (99 / Math.max(1.01, Number($('#target', el).value) || 2)).toFixed(2) + '%'; };
  $('#go', el).onclick = lockGo(async () => {
    const r = await play('limbo', { bet: getBet(el), target: Number($('#target', el).value) });
    const end = r.detail.result; const steps = 18;
    for (let i = 1; i <= steps; i++) { $('#out', el).textContent = (1 + (Math.min(end, 50) - 1) * (i / steps)).toFixed(2) + 'x'; await sleep(25); }
    $('#out', el).textContent = end.toFixed(2) + 'x';
    $('#out', el).className = 'bigmult ' + (r.payout ? 'win' : 'lose');
    $('#res', el).innerHTML = resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  });
};

// ---------- Coin Flip ----------
GameUIs.coinflip = (el) => {
  el.innerHTML = layout(`${betInput()}<p class="muted">Pays 1.98x.</p><div class="row"><button class="btn primary" style="flex:1" data-p="heads">Heads</button><button class="btn primary" style="flex:1" data-p="tails">Tails</button></div>`,
  `<div class="bigmult" id="coin" style="font-size:110px">🪙</div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  $$('[data-p]', el).forEach((b) => b.onclick = guard(async () => {
    const r = await play('coinflip', { bet: getBet(el), pick: b.dataset.p });
    $('#coin', el).animate([{ transform: 'rotateY(0)' }, { transform: 'rotateY(1440deg)' }], { duration: 700, easing: 'ease-out' });
    await sleep(700);
    $('#coin', el).textContent = r.detail.side === 'heads' ? '👑' : '🦅';
    $('#res', el).innerHTML = `${r.detail.side.toUpperCase()}! ` + resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  }));
};

// ---------- Plinko ----------
GameUIs.plinko = (el) => {
  let risk = 'medium';
  const tables = App.gameMeta.plinko;
  el.innerHTML = layout(`${betInput()}<div><label>Risk</label><div class="row">${['low', 'medium', 'high'].map((r) => `<button class="btn ${r === risk ? 'sel' : ''}" data-risk="${r}">${r}</button>`).join('')}</div></div>
    <button class="btn primary big" id="go">Drop ball</button>`,
  `<canvas class="plinko" id="cv" width="560" height="420"></canvas><div class="mults" id="mults"></div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  const cv = $('#cv', el), ctx = cv.getContext('2d'), rows = 12, W = 560, gap = 40, top = 30;
  const pegX = (r, i) => W / 2 + (i - r / 2) * gap;
  const pegY = (r) => top + r * 30;
  function drawPegs() {
    ctx.clearRect(0, 0, W, 420); ctx.fillStyle = '#6b5aa8';
    for (let r = 0; r < rows; r++) for (let i = 0; i <= r + 1; i++) { ctx.beginPath(); ctx.arc(pegX(r + 1, i), pegY(r), 4, 0, 7); ctx.fill(); }
  }
  const renderMults = (hit) => { $('#mults', el).innerHTML = tables[risk].map((m, i) => `<span class="${i === hit ? 'hit' : ''}">${m}x</span>`).join(''); };
  drawPegs(); renderMults();
  $$('[data-risk]', el).forEach((b) => b.onclick = () => { risk = b.dataset.risk; $$('[data-risk]', el).forEach((x) => x.classList.toggle('sel', x === b)); renderMults(); });
  $('#go', el).onclick = lockGo(async () => {
    const r = await play('plinko', { bet: getBet(el), risk });
    let pos = 0;
    for (let row = 0; row <= rows; row++) {
      drawPegs();
      const x = W / 2 + (pos - row / 2) * gap, y = pegY(row) - 14;
      ctx.fillStyle = '#ff8a00'; ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fill();
      if (row < rows) pos += r.detail.path[row];
      await sleep(70);
    }
    renderMults(r.detail.bucket);
    $('#res', el).innerHTML = resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  });
};

// ---------- Lucky Wheel ----------
GameUIs.wheel = (el) => {
  const table = App.gameMeta.wheel, n = table.length;
  const colors = (m) => (m === 0 ? '#2b2150' : m < 2 ? '#4da3ff' : m < 3 ? '#2ee59d' : m < 4 ? '#ff8a00' : '#ff3d7f');
  const grad = table.map((m, i) => `${colors(m)} ${(i * 360) / n}deg ${((i + 1) * 360) / n}deg`).join(',');
  el.innerHTML = layout(`${betInput()}<button class="btn primary big" id="go">Spin</button>
    <div class="muted" style="font-size:13px">${[...new Set(table)].sort((a, b) => a - b).map((m) => `<span style="color:${colors(m)}">■</span> ${m}x (${table.filter((x) => x === m).length}/${n})`).join('<br>')}</div>`,
  `<div class="wheel-pointer">▼</div><div class="wheel" id="wheel" style="background:conic-gradient(${grad})"></div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  let turns = 0;
  $('#go', el).onclick = lockGo(async () => {
    const r = await play('wheel', { bet: getBet(el) });
    turns += 5;
    const seg = 360 / n, target = turns * 360 + (360 - (r.detail.index * seg + seg / 2));
    $('#wheel', el).style.transform = `rotate(${target}deg)`;
    await sleep(3000);
    $('#res', el).innerHTML = `${table[r.detail.index]}x · ` + resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  });
};

// ---------- Slots ----------
GameUIs.slots = (el) => {
  const pt = App.gameMeta.slots;
  el.innerHTML = layout(`${betInput()}<button class="btn primary big" id="go">Spin</button>
    <div class="paytable">${Object.entries(pt.pay).map(([s, m]) => `<span>${s}${s}${s}</span><span>${m}x</span><span></span>`).join('')}<span>🍒🍒 any</span><span>${pt.cherry2}x</span><span></span></div>`,
  `<div class="slot-reels"><div class="reel">🍒</div><div class="reel">🔔</div><div class="reel">💎</div></div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  $('#go', el).onclick = lockGo(async () => {
    $('#go', el).disabled = true;
    try {
      const reels = $$('.reel', el); reels.forEach((x) => x.classList.add('spin'));
      const r = await play('slots', { bet: getBet(el) });
      for (let i = 0; i < 3; i++) { await sleep(350); reels[i].classList.remove('spin'); reels[i].textContent = r.detail.reels[i]; }
      $('#res', el).innerHTML = resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
    } finally { $('#go', el).disabled = false; }
  });
};

// ---------- Roulette ----------
GameUIs.roulette = (el) => {
  const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  let chip = 10; const bets = new Map(); // key -> {type,value,amount}
  const nums = []; for (let i = 1; i <= 36; i++) nums.push(i);
  const cell = (key, label, cls, span = 1) => `<div class="rcell ${cls}" data-k="${key}" style="grid-column:span ${span}">${label}</div>`;
  el.innerHTML = layout(`<div><label>Chip size</label><div class="row">${[1, 10, 100, 1000].map((c) => `<button class="btn small ${c === chip ? 'sel' : ''}" data-c="${c}">${c}</button>`).join('')}</div></div>
    <div class="muted">Total bet: <b id="total">0</b></div><div class="row"><button class="btn" id="clear">Clear</button><button class="btn primary" id="go" style="flex:1">Spin</button></div>
    <p class="muted" style="font-size:13px">Number 36x · Red/Black/Odd/Even/1-18/19-36 2x · Dozens & columns 3x</p>`,
  `<div class="rnum" id="num">?</div><div class="result" id="res"></div>
   <div class="roulette-board">${cell('straight:0', '0', 'green', 12)}${nums.map((n) => cell('straight:' + n, n, RED.has(n) ? 'red' : 'black')).join('')}
   ${cell('dozen:1', '1st 12', 'out', 4)}${cell('dozen:2', '2nd 12', 'out', 4)}${cell('dozen:3', '3rd 12', 'out', 4)}${cell('column:1', 'Col 1', 'out', 4)}${cell('column:2', 'Col 2', 'out', 4)}${cell('column:3', 'Col 3', 'out', 4)}
   ${cell('low:0', '1-18', 'out', 2)}${cell('even:0', 'Even', 'out', 2)}${cell('red:0', 'Red', 'red', 2)}${cell('black:0', 'Black', 'black', 2)}${cell('odd:0', 'Odd', 'out', 2)}${cell('high:0', '19-36', 'out', 2)}</div><div id="fair"></div>`);
  const render = () => {
    $$('.rcell', el).forEach((c) => { const b = bets.get(c.dataset.k); c.querySelector('.stake')?.remove(); if (b) c.insertAdjacentHTML('beforeend', `<span class="stake">${fmt(b.amount)}</span>`); });
    $('#total', el).textContent = fmt([...bets.values()].reduce((s, b) => s + b.amount, 0));
  };
  $$('[data-c]', el).forEach((b) => b.onclick = () => { chip = Number(b.dataset.c); $$('[data-c]', el).forEach((x) => x.classList.toggle('sel', x === b)); });
  $$('.rcell', el).forEach((c) => c.onclick = () => {
    const [type, value] = c.dataset.k.split(':');
    const b = bets.get(c.dataset.k) || { type, value: Number(value), amount: 0 };
    b.amount += chip; bets.set(c.dataset.k, b); render();
  });
  $('#clear', el).onclick = () => { bets.clear(); render(); };
  $('#go', el).onclick = lockGo(async () => {
    if (!bets.size) return toast('Place a bet on the board first');
    const r = await play('roulette', { bets: [...bets.values()] });
    for (let i = 0; i < 14; i++) { $('#num', el).textContent = Math.floor(Math.random() * 37); await sleep(50 + i * 10); }
    const d = r.detail; $('#num', el).textContent = d.number;
    $('#num', el).style.background = d.color === 'red' ? '#b3123a' : d.color === 'black' ? '#222' : '#0d7a4a';
    $('#res', el).innerHTML = resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  });
};

// ---------- Mines ----------
GameUIs.mines = (el) => {
  let st = null;
  el.innerHTML = layout(`${betInput()}<div><label>Mines</label><select id="mines" style="width:100%">${Array.from({ length: 24 }, (_, i) => `<option ${i + 1 === 3 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></div>
    <button class="btn primary big" id="start">Start</button><button class="btn win big hidden" id="cash">Cash out</button>
    <div class="muted" id="info"></div>`,
  `<div class="mines-grid" id="grid"></div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  const render = () => {
    const done = !st || st.done;
    $('#grid', el).innerHTML = Array.from({ length: 25 }, (_, i) => {
      const open = st?.revealed?.includes(i), bomb = st?.bombs?.includes(i);
      let cls = 'tile', icon = '';
      if (open) { cls += ' open'; icon = '💎'; }
      else if (st?.done && bomb) { cls += ' bomb' + (st.hit === i ? '' : ' dim'); icon = '💣'; }
      else if (st?.done) { cls += ' dim'; }
      return `<div class="${cls}" data-t="${i}">${icon}</div>`;
    }).join('');
    $('#start', el).classList.toggle('hidden', !done);
    $('#cash', el).classList.toggle('hidden', done);
    $('#cash', el).disabled = !st || !st.revealed.length;
    $('#info', el).innerHTML = st && !st.done ? `Current ${st.currentMult}x (${fmt(Math.floor(st.bet * st.currentMult))}) · next tile ${st.nextMult}x` : '';
    $$('.tile', el).forEach((t) => t.onclick = () => !done && !t.classList.contains('open') && act('reveal', { tile: Number(t.dataset.t) }));
  };
  const act = guard(async (action, body = {}) => {
    st = await stepCall('mines', action, body);
    if (st.done) {
      $('#res', el).innerHTML = st.payout ? resultHtml({ ...st, payout: st.payout }) : `<span class="lose">💥 Boom! −${fmt(st.bet)} chips</span>`;
      $('#fair', el).innerHTML = fairHtml(st.proof);
    } else $('#res', el).innerHTML = '';
    render();
  });
  $('#start', el).onclick = () => act('start', { bet: getBet(el), mines: Number($('#mines', el).value) });
  $('#cash', el).onclick = () => act('cashout');
  stepState().then((s) => { if (s.mines) st = s.mines; render(); }).catch(() => render());
};

// ---------- Blackjack ----------
GameUIs.blackjack = (el) => {
  let st = null;
  el.innerHTML = layout(`${betInput()}<button class="btn primary big" id="deal">Deal</button>
    <div class="row hidden" id="acts"><button class="btn" id="hit" style="flex:1">Hit</button><button class="btn" id="stand" style="flex:1">Stand</button><button class="btn" id="double" style="flex:1">Double</button></div>
    <p class="muted" style="font-size:13px">Blackjack pays 3:2. Dealer stands on 17. 6 decks.</p>`,
  `<div class="hand-label">Dealer <b id="dt"></b></div><div id="dealer"></div><div class="result" id="res"></div><div id="player"></div><div class="hand-label">You <b id="pt"></b></div><div id="fair"></div>`);
  wireBet(el);
  const render = () => {
    const done = !st || st.done;
    $('#deal', el).classList.toggle('hidden', !done);
    $('#acts', el).classList.toggle('hidden', done);
    if (!st) return;
    $('#dealer', el).innerHTML = st.dealer.map((c) => cardHtml(c)).join('') + (st.done ? '' : cardHtml());
    $('#player', el).innerHTML = st.player.map((c) => cardHtml(c)).join('');
    $('#dt', el).textContent = st.dealerTotal; $('#pt', el).textContent = st.playerTotal;
    $('#double', el).disabled = st.player.length !== 2;
    if (st.done) {
      const msg = st.payout > st.bet ? (st.playerTotal === 21 && st.player.length === 2 && st.payout === Math.floor(st.bet * 2.5) ? 'Blackjack! ' : 'You win! ') : st.payout === st.bet ? '' : st.playerTotal > 21 ? 'Bust. ' : 'Dealer wins. ';
      $('#res', el).innerHTML = msg + resultHtml(st);
      $('#fair', el).innerHTML = fairHtml(st.proof);
    } else $('#res', el).innerHTML = '';
  };
  const act = guard(async (action, body = {}) => { st = await stepCall('blackjack', action, body); render(); });
  $('#deal', el).onclick = () => act('start', { bet: getBet(el) });
  $('#hit', el).onclick = () => act('hit'); $('#stand', el).onclick = () => act('stand'); $('#double', el).onclick = () => act('double');
  stepState().then((s) => { if (s.blackjack) st = s.blackjack; render(); }).catch(() => render());
};

// ---------- Rocket (crash) ----------
GameUIs.crash = (el) => {
  el.innerHTML = layout(`${betInput()}<div><label>Auto cash-out (optional)</label><input id="auto" type="number" step="0.01" min="1.01" placeholder="e.g. 2.00" style="width:100%"></div>
    <button class="btn primary big" id="act">Join next round</button><div class="muted" id="phase"></div>`,
  `<div class="hist" id="hist"></div><canvas class="crash" id="cv" width="560" height="300"></canvas><div class="bigmult" id="mult">1.00x</div><div class="crash-bets" id="bets"></div><div class="fairbox" id="hash"></div>`);
  wireBet(el);
  const cv = $('#cv', el), ctx = cv.getContext('2d');
  let st = null, offset = 0, raf;
  const myName = () => App.me?.username;
  const mine = () => st?.bets.find((b) => b.username === myName());
  function draw() {
    raf = requestAnimationFrame(draw);
    if (!st) return;
    const now = Date.now() + offset;
    ctx.clearRect(0, 0, 560, 300);
    if (st.phase === 'betting') {
      const left = Math.max(0, (st.bettingEndsAt - now) / 1000);
      $('#mult', el).textContent = `Starts in ${left.toFixed(1)}s`; $('#mult', el).className = 'bigmult muted';
      return;
    }
    const t = (st.phase === 'running' ? now : now) - st.startedAt;
    let m = st.phase === 'crashed' ? st.crashPoint : Math.floor(Math.exp(0.00006 * t) * 100) / 100;
    $('#mult', el).textContent = m.toFixed(2) + 'x';
    $('#mult', el).className = 'bigmult ' + (st.phase === 'crashed' ? 'lose' : 'win');
    const tMax = Math.max(8000, Math.log(m) / 0.00006), mMax = Math.max(2, m * 1.15);
    ctx.strokeStyle = st.phase === 'crashed' ? '#ff5470' : '#ff8a00'; ctx.lineWidth = 4; ctx.beginPath();
    const end = st.phase === 'crashed' ? Math.log(st.crashPoint) / 0.00006 : t;
    let x = 0, y = 290;
    for (let s = 0; s <= 60; s++) {
      const tt = (end * s) / 60; const mm = Math.exp(0.00006 * tt);
      x = 10 + (tt / tMax) * 520; y = 290 - ((mm - 1) / (mMax - 1)) * 270;
      s ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
    ctx.font = '30px serif'; ctx.fillText(st.phase === 'crashed' ? '💥' : '🚀', x - 12, y + 8);
  }
  function renderState() {
    if (!st) return;
    offset = st.now - Date.now();
    const b = mine();
    const btn = $('#act', el);
    if (st.phase === 'betting') { btn.textContent = b ? 'Joined ✓' : 'Join this round'; btn.disabled = !!b; btn.className = 'btn primary big'; }
    else if (st.phase === 'running') { btn.textContent = b && !b.cashedAt ? 'Cash out' : b ? `Cashed at ${b.cashedAt}x` : 'Wait for next round'; btn.disabled = !(b && !b.cashedAt); btn.className = 'btn big ' + (b && !b.cashedAt ? 'win' : ''); }
    else { btn.textContent = 'Next round soon…'; btn.disabled = true; btn.className = 'btn big'; }
    $('#phase', el).textContent = st.phase === 'crashed' ? `Crashed at ${st.crashPoint}x` : '';
    $('#hist', el).innerHTML = st.history.map((h) => `<span class="${h.crash >= 2 ? 'good' : 'bad'}" title="Round ${h.id} seed ${esc(h.seed)}">${h.crash}x</span>`).join('');
    $('#bets', el).innerHTML = st.bets.map((x) => `<div><span>${esc(x.avatar)} ${esc(x.username)}</span><span>${fmt(x.bet)}</span><span class="${x.cashedAt ? 'win' : st.phase === 'crashed' ? 'lose' : 'muted'}">${x.cashedAt ? x.cashedAt + 'x' : st.phase === 'crashed' ? '💥' : '…'}</span></div>`).join('') || '<div class="muted">No players yet this round</div>';
    $('#hash', el).textContent = `Round ${st.id} · hash ${st.hash}${st.seed ? ' · seed ' + st.seed : ''}`;
  }
  window.onCrashState = (s) => { st = s; renderState(); };
  $('#act', el).onclick = guard(async () => {
    if (st?.phase === 'betting') { await api('/crash/bet', { method: 'POST', body: withT({ bet: getBet(el), auto: $('#auto', el).value || null }) }); window.TCTX ? TCTX.refresh() : refreshMe(); }
    else if (st?.phase === 'running') await api('/crash/cashout', { method: 'POST' });
  });
  draw();
  return () => { cancelAnimationFrame(raf); window.onCrashState = null; };
};

// ---------- Color Rush (shared round) ----------
GameUIs.colors = (el) => {
  let st = null, offset = 0, timer;
  const dot = (c) => ({ red: '#ff3d5f', green: '#21c77a', violet: '#9b5cff' }[c]);
  const ballBg = (n) => { const cs = n === 0 ? ['red', 'violet'] : n === 5 ? ['green', 'violet'] : n % 2 ? ['green'] : ['red']; return cs.length > 1 ? `linear-gradient(135deg, ${dot(cs[0])} 50%, ${dot(cs[1])} 50%)` : dot(cs[0]); };
  el.innerHTML = layout(`${betInput()}
    <div><label>Pick a colour</label><div class="row"><button class="btn colorbtn" style="background:#21c77a" data-pick="green">Green</button><button class="btn colorbtn" style="background:#9b5cff" data-pick="violet">Violet</button><button class="btn colorbtn" style="background:#ff3d5f" data-pick="red">Red</button></div></div>
    <div><label>…or a number</label><div class="numgrid">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button class="ball" data-pick="${n}" style="background:${ballBg(n)}">${n}</button>`).join('')}</div></div>
    <div class="row"><button class="btn" style="flex:1" data-pick="small">Small 0-4</button><button class="btn" style="flex:1" data-pick="big">Big 5-9</button></div>
    <p class="muted" style="font-size:12px" id="pays"></p>`,
  `<div class="timer" id="cd">–</div><div id="phase" class="muted"></div><div class="ball big" id="result">?</div><div class="result" id="res"></div>
   <div><div class="hand-label">Last results</div><div class="hist" id="hist"></div></div><div class="crash-bets" id="bets"></div><div class="fairbox" id="hash"></div>`);
  wireBet(el);
  $$('[data-pick]', el).forEach((b) => b.onclick = guard(async () => {
    const r = await api('/colors/bet', { method: 'POST', body: withT({ pick: b.dataset.pick, amount: getBet(el) }) });
    onBalance(r); toast(`Bet ${fmt(getBet(el))} on ${b.dataset.pick}`, 'ok');
  }));
  function render() {
    if (!st) return;
    offset = st.now - Date.now();
    $('#pays', el).textContent = `Pays: colour ${st.pays.color}x (${st.pays.colorOnViolet}x on 0/5) · violet ${st.pays.violet}x · number ${st.pays.number}x · big/small ${st.pays.size}x`;
    $('#phase', el).textContent = st.phase === 'betting' ? `Round ${st.id}: place your bets` : `Round ${st.id} result`;
    if (st.phase === 'result') { $('#result', el).textContent = st.result; $('#result', el).style.background = ballBg(st.result); }
    else { $('#result', el).textContent = '?'; $('#result', el).style.background = ''; }
    $('#hist', el).innerHTML = st.history.slice(0, 15).map((h) => `<span class="ball mini" style="background:${ballBg(h.n)}" title="Round ${h.id} seed ${esc(h.seed)}">${h.n}</span>`).join('');
    const me = App.me?.username;
    $('#bets', el).innerHTML = st.bets.map((b) => `<div><span>${esc(b.avatar)} ${esc(b.username)}</span><span>${esc(b.pick)}</span><span>${fmt(b.amount)}</span><span class="${b.payout ? 'win' : b.payout === 0 ? 'lose' : 'muted'}">${b.payout != null ? (b.payout ? '+' + fmt(b.payout) : '–') : '…'}</span></div>`).join('') || '<div class="muted">No bets yet this round</div>';
    $('#hash', el).textContent = `hash ${st.hash}${st.seed ? ' · seed ' + st.seed : ''}`;
    const mine = st.phase === 'result' ? st.bets.filter((b) => b.username === me) : [];
    $('#res', el).innerHTML = mine.length ? mine.map((b) => b.payout ? `<span class="win">${esc(b.pick)} +${fmt(b.payout)}</span>` : `<span class="lose">${esc(b.pick)} −${fmt(b.amount)}</span>`).join(' · ') : '';
  }
  timer = setInterval(() => { if (st) { const left = Math.max(0, (st.endsAt - (Date.now() + offset)) / 1000); $('#cd', el).textContent = st.phase === 'betting' ? `00:${String(Math.ceil(left)).padStart(2, '0')}` : '⏳'; $('#cd', el).classList.toggle('low', left < 5); } }, 200);
  window.onColorsState = (s) => { st = s; render(); if (s.phase === 'result' && window.TCTX) TCTX.refresh(); };
  return () => { clearInterval(timer); window.onColorsState = null; };
};

// ---------- Jhandi Munda ----------
GameUIs.jhandimunda = (el) => {
  const { table, symbols } = App.gameMeta.jhandi;
  let pick = symbols[4];
  el.innerHTML = layout(`${betInput()}<div><label>Your symbol</label><div class="row">${symbols.map((s) => `<button class="btn sym ${s === pick ? 'sel' : ''}" data-s="${s}">${s}</button>`).join('')}</div></div>
    <button class="btn primary big" id="go">Roll 6 dice</button>
    <div class="paytable">${[2, 3, 4, 5, 6].map((k) => `<span>${k} match</span><span>${table[k]}x</span><span></span>`).join('')}</div>`,
  `<div class="jdice" id="dice">${symbols.map((s) => `<span class="jdie">${s}</span>`).join('')}</div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  $$('[data-s]', el).forEach((b) => b.onclick = () => { pick = b.dataset.s; $$('[data-s]', el).forEach((x) => x.classList.toggle('sel', x === b)); });
  $('#go', el).onclick = lockGo(async () => {
    const r = await play('jhandimunda', { bet: getBet(el), pick });
    const dies = $$('.jdie', el);
    for (let i = 0; i < 8; i++) { dies.forEach((d) => d.textContent = symbols[Math.floor(Math.random() * 6)]); await sleep(70); }
    dies.forEach((d, i) => { d.textContent = r.detail.dice[i]; d.classList.toggle('hit', r.detail.dice[i] === pick); });
    $('#res', el).innerHTML = `${r.detail.hits} × ${pick} · ` + resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  });
};

// ---------- Hi-Lo ----------
GameUIs.hilo = (el) => {
  let st = null;
  el.innerHTML = layout(`${betInput()}<button class="btn primary big" id="start">Start</button>
    <div class="stack hidden" id="acts"><button class="btn big" id="hi"></button><button class="btn big" id="lo"></button>
    <div class="row"><button class="btn" id="skip" style="flex:1">Skip card</button><button class="btn win" id="cash" style="flex:1">Cash out</button></div></div>
    <p class="muted" style="font-size:13px">Guess if the next card is higher-or-same or lower-or-same. Ace is high. Each right guess grows your multiplier.</p>`,
  `<div id="card">${cardHtml()}</div><div class="bigmult" id="mult" style="font-size:44px">1.00x</div><div id="trail" class="row" style="justify-content:center"></div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  const render = () => {
    const done = !st || st.done;
    $('#start', el).classList.toggle('hidden', !done); $('#acts', el).classList.toggle('hidden', done);
    if (!st) return;
    const c = st.cards[st.cards.length - 1];
    $('#card', el).innerHTML = cardHtml(c);
    $('#mult', el).textContent = st.mult.toFixed(2) + 'x';
    $('#trail', el).innerHTML = st.cards.slice(0, -1).map((x) => cardHtml(x, true)).join('');
    $('#hi', el).innerHTML = `⬆ Higher or same · ${(st.higher.chance * 100).toFixed(0)}% · ${st.higher.mult}x`; $('#hi', el).disabled = st.higher.chance >= 1;
    $('#lo', el).innerHTML = `⬇ Lower or same · ${(st.lower.chance * 100).toFixed(0)}% · ${st.lower.mult}x`; $('#lo', el).disabled = st.lower.chance >= 1;
    $('#cash', el).disabled = st.mult <= 1;
    if (st.done) { $('#res', el).innerHTML = st.payout ? resultHtml(st) : `<span class="lose">Wrong guess: −${fmt(st.bet)}</span>`; $('#fair', el).innerHTML = fairHtml(st.proof); }
    else $('#res', el).innerHTML = '';
  };
  const act = guard(async (a, body = {}) => { st = await stepCall('hilo', a, body); render(); });
  $('#start', el).onclick = () => act('start', { bet: getBet(el) });
  $('#hi', el).onclick = () => act('higher'); $('#lo', el).onclick = () => act('lower');
  $('#skip', el).onclick = () => act('skip'); $('#cash', el).onclick = () => act('cashout');
  stepState().then((s) => { if (s.hilo) st = s.hilo; render(); }).catch(() => render());
};

// ---------- Keno ----------
GameUIs.keno = (el) => {
  const tables = App.gameMeta.keno; const picks = new Set();
  el.innerHTML = layout(`${betInput()}<div class="muted">Picked <b id="cnt">0</b>/10</div>
    <div class="row"><button class="btn" id="auto" style="flex:1">Random 5</button><button class="btn" id="clr" style="flex:1">Clear</button></div>
    <button class="btn primary big" id="go">Draw</button><div class="paytable" id="pt"></div>`,
  `<div class="keno-grid" id="grid">${Array.from({ length: 40 }, (_, i) => `<div class="kcell" data-n="${i + 1}">${i + 1}</div>`).join('')}</div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  const upd = () => {
    $$('.kcell', el).forEach((c) => c.classList.toggle('pick', picks.has(Number(c.dataset.n))));
    $('#cnt', el).textContent = picks.size;
    const t = tables[picks.size];
    $('#pt', el).innerHTML = t ? t.map((m, h) => m ? `<span>${h} hits</span><span>${m}x</span><span></span>` : '').join('') : '';
  };
  $$('.kcell', el).forEach((c) => c.onclick = () => { const n = Number(c.dataset.n); if (picks.has(n)) picks.delete(n); else if (picks.size < 10) picks.add(n); $$('.kcell', el).forEach((x) => x.classList.remove('drawn', 'hitk')); upd(); });
  $('#clr', el).onclick = () => { picks.clear(); upd(); };
  $('#auto', el).onclick = () => { picks.clear(); while (picks.size < 5) picks.add(1 + Math.floor(Math.random() * 40)); upd(); };
  $('#go', el).onclick = lockGo(async () => {
    if (!picks.size) return toast('Pick some numbers first');
    const r = await play('keno', { bet: getBet(el), picks: [...picks] });
    $$('.kcell', el).forEach((x) => x.classList.remove('drawn', 'hitk'));
    for (const n of r.detail.drawn) { const c = $(`[data-n="${n}"]`, el); c.classList.add(picks.has(n) ? 'hitk' : 'drawn'); await sleep(90); }
    $('#res', el).innerHTML = `${r.detail.hits.length} hits · ` + resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
  });
  upd();
};

// ---------- Lucky Racers ----------
GameUIs.racers = (el) => {
  const racers = App.gameMeta.racers; let pick = racers[0].id;
  el.innerHTML = layout(`${betInput()}<div><label>Back a racer</label><div class="racer-picks">${racers.map((r) => `<button class="btn ${r.id === pick ? 'sel' : ''}" data-racer="${r.id}">${r.icon}<small>${r.mult}x</small></button>`).join('')}</div></div>
    <button class="btn primary big" id="go">Start race</button>`,
  `<div class="track" id="track">${racers.map((r) => `<div class="lane"><span class="racer" data-id="${r.id}">${r.icon}</span><span class="finish">🏁</span></div>`).join('')}</div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  $$('[data-racer]', el).forEach((b) => b.onclick = () => { pick = b.dataset.racer; $$('[data-racer]', el).forEach((x) => x.classList.toggle('sel', x === b)); });
  $('#go', el).onclick = lockGo(async () => {
    $('#go', el).disabled = true;
    try {
      const r = await play('racers', { bet: getBet(el), pick });
      const cars = $$('.racer', el); const pos = cars.map(() => 0);
      const winIdx = racers.findIndex((x) => x.id === r.detail.winner);
      cars.forEach((c) => { c.style.left = '0%'; });
      for (let step = 0; step < 40; step++) {
        cars.forEach((c, i) => { pos[i] = Math.min(i === winIdx ? 88 : 84, pos[i] + Math.random() * 3.2 + (i === winIdx ? 0.6 : 0)); c.style.left = pos[i] + '%'; });
        await sleep(55);
      }
      cars[winIdx].style.left = '88%';
      $('#res', el).innerHTML = `${racers[winIdx].icon} wins! ` + resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof);
    } finally { $('#go', el).disabled = false; }
  });
};
