/* Ten more American-style house games: Casino War, Red Dog, Money Wheel, Speed Bingo, Pick 3,
   Shell Game, Hot Dice, Field Goal, Hot Hand and Bowling. Free chips only. */
Object.assign(GAME_COLORS, {
  war: ['#991b1b', '#1f2937'], reddog: ['#dc2626', '#7c2d12'], moneywheel: ['#ca8a04', '#be123c'], bingo: ['#2563eb', '#db2777'], pick3: ['#16a34a', '#0e7490'],
  shell: ['#a16207', '#4c1d95'], hotdice: ['#ea580c', '#b91c1c'], fieldgoal: ['#15803d', '#78350f'], hoops: ['#ea580c', '#1e3a8a'], bowling: ['#0369a1', '#7e22ce'],
});
Object.assign(GAME_ICONS, { war: '⚔️', reddog: '🐕', moneywheel: '🎡', bingo: '🎱', pick3: '🎟️', shell: '🎩', hotdice: '🔥', fieldgoal: '🏈', hoops: '🏀', bowling: '🎳' });

(() => { // own scope: these helper names must not clash with other scripts' globals
const DIE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const pop = (node) => { node.classList.remove('g3pop'); void node.offsetWidth; node.classList.add('g3pop'); };
const finish = (el, r, head) => { $('#res', el).innerHTML = `${head} — ` + resultHtml(r); $('#fair', el).innerHTML = fairHtml(r.proof); };
const flicker = async (node, n = 8) => { if (reducedMotion()) return; for (let i = 0; i < n; i++) { node.innerHTML = cardHtml({ r: 2 + ((i * 5) % 13), s: 'SHDC'[i % 4] }); await sleep(55); } };

// ---------- Casino War ----------
GameUIs.war = (el) => {
  const m = M2().war;
  const c = choices(el, 'pick', [['war', `Play War<small>win ${m.win}x</small>`], ['tie', `Bet on a Tie<small>${m.tie}x</small>`]], 'war');
  el.innerHTML = layout(`${betInput()}<div><label>Your bet</label>${c.html}</div><button class="btn primary big" id="go">Deal</button>
    <p class="muted" style="font-size:13px">One card each, Ace high. Higher card wins ${m.win}x. A tie goes to war: one more card each. Win the war for ${m.warWin}x, tie it again and you get your bet back.</p>`,
  `<div class="war-table"><div class="war-side"><small>DEALER</small><div id="dc">${cardHtml()}</div></div><div class="war-vs">VS</div><div class="war-side"><small>YOU</small><div id="yc">${cardHtml()}</div></div></div>
   <div class="war-table war-round hidden" id="war"><div class="war-side"><small>DEALER</small><div id="dc2"></div></div><div class="war-vs">⚔️ WAR</div><div class="war-side"><small>YOU</small><div id="yc2"></div></div></div>
   <div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#res', el).innerHTML = ''; $('#war', el).classList.add('hidden');
    const r = await play('war', { bet: getBet(el), pick: c.get() }); const d = r.detail;
    await flicker($('#dc', el), 6); $('#dc', el).innerHTML = cardHtml(d.dealer); pop($('#dc', el));
    await flicker($('#yc', el), 6); $('#yc', el).innerHTML = cardHtml(d.you); pop($('#yc', el));
    if (d.war) {
      await sleep(500); $('#war', el).classList.remove('hidden');
      await flicker($('#dc2', el), 6); $('#dc2', el).innerHTML = cardHtml(d.war.dealer);
      await flicker($('#yc2', el), 6); $('#yc2', el).innerHTML = cardHtml(d.war.you); pop($('#war', el));
    }
    finish(el, r, { win: '🏆 Higher card!', lose: 'Dealer is higher', tie: '🤝 It\'s a tie!', notie: 'No tie', warwin: '⚔️ You won the war!', warlose: 'Lost the war', wartie: 'War tied again: bet back' }[d.outcome]);
  }));
};

// ---------- Red Dog ----------
GameUIs.reddog = (el) => {
  const m = M2().reddog;
  el.innerHTML = layout(`${betInput()}<button class="btn primary big" id="go">Deal</button>
    <div class="paytable"><span>Spread 1</span><span>${m[1]}x</span><span></span><span>Spread 2</span><span>${m[2]}x</span><span></span><span>Spread 3</span><span>${m[3]}x</span><span></span><span>Spread 4+</span><span>${m.wide}x</span><span></span><span>Three of a kind</span><span>${m.trips}x</span><span></span></div>
    <p class="muted" style="font-size:13px">Two cards are dealt. The third has to land <b>between</b> them. The spread is how many ranks fit between (5 and 9: spread 3). Cards next to each other, or a pair, give your bet back, unless the pair turns into three of a kind.</p>`,
  `<div class="rd-row"><div id="c0">${cardHtml()}</div><div class="rd-mid" id="c2">${cardHtml()}</div><div id="c1">${cardHtml()}</div></div><div class="rd-spread" id="spread">&nbsp;</div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#res', el).innerHTML = ''; $('#spread', el).innerHTML = '&nbsp;'; $('#c2', el).innerHTML = cardHtml();
    const r = await play('reddog', { bet: getBet(el) }); const d = r.detail;
    for (const i of [0, 1]) { await flicker($(`#c${i}`, el), 5); $(`#c${i}`, el).innerHTML = cardHtml(d.cards[i]); pop($(`#c${i}`, el)); }
    $('#spread', el).textContent = d.spread != null ? `Spread ${d.spread}: pays ${d.spread >= 4 ? m.wide : m[d.spread]}x` : d.outcome === 'consecutive' ? 'Back to back: push' : 'A pair! Will it be three?';
    if (d.outcome !== 'consecutive') { await sleep(500); await flicker($('#c2', el), 8); $('#c2', el).innerHTML = cardHtml(d.cards[2]); pop($('#c2', el)); }
    finish(el, r, { inside: '🎯 In between!', outside: 'Outside the spread', consecutive: 'Back to back cards: push', pairpush: 'Pair: push', trips: '🔥 Three of a kind!' }[d.outcome]);
  }));
};

// ---------- Money Wheel ----------
GameUIs.moneywheel = (el) => {
  const { pays, slots } = M2().moneywheel;
  const label = (k) => (k === 'joker' ? '🃏' : k === 'flag' ? '🇺🇸' : '$' + k);
  const c = choices(el, 'pick', Object.keys(pays).map((k) => [k, `${label(k)}<small>${pays[k]}x</small>`]), '1');
  const strip = [...slots, ...slots, ...slots].map((k) => `<span class="mw-slot mw-${k}">${label(k)}</span>`).join('');
  el.innerHTML = layout(`${betInput()}<div><label>Your symbol</label>${c.html}</div><button class="btn primary big" id="go">Spin the wheel</button>
    <p class="muted" style="font-size:13px">54 slots: $1 ×24, $2 ×15, $5 ×7, $10 ×4, $20 ×2, and one 🃏 and one 🇺🇸. The rarer the symbol, the bigger the pay.</p>`,
  `<div class="mw-window"><div class="mw-pointer">▼</div><div class="mw-strip" id="strip">${strip}</div></div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  const W = 64; // slot width incl. gap, matches the CSS
  const place = (slot, animate) => {
    const s = $('#strip', el), mid = $('.mw-window', el).clientWidth / 2;
    s.style.transition = animate && !reducedMotion() ? 'transform 2.6s cubic-bezier(.12,.7,.15,1)' : 'none';
    s.style.transform = `translateX(${mid - (54 + slot) * W - W / 2}px)`;
  };
  requestAnimationFrame(() => place(0, false));
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#res', el).innerHTML = ''; $$('.mw-slot', el).forEach((s) => s.classList.remove('on'));
    const r = await play('moneywheel', { bet: getBet(el), pick: c.get() }); const d = r.detail;
    place(d.slot - 54 + 3, false); void el.offsetWidth; place(d.slot, true);
    await sleep(reducedMotion() ? 100 : 2700);
    $$('.mw-slot', el)[54 + d.slot].classList.add('on');
    finish(el, r, `Landed on ${label(d.land)}`);
  }));
};

// ---------- Speed Bingo ----------
GameUIs.bingo = (el) => {
  const m = M2().bingo;
  el.innerHTML = layout(`${betInput()}<button class="btn primary big" id="go">Play a card</button>
    <div class="paytable"><span>1 line</span><span>${m.pays[1]}x</span><span></span><span>2 lines</span><span>${m.pays[2]}x</span><span></span><span>3 lines</span><span>${m.pays[3]}x</span><span></span><span>4+ lines</span><span>${m.pays[4]}x</span><span></span></div>
    <p class="muted" style="font-size:13px">You get a fresh card and ${m.calls} of the 75 balls are called. Any full row, column or diagonal is a line. The middle square is free.</p>`,
  `<div class="bg-ball" id="ball">–</div><div class="bg-card" id="card">${'BINGO'.split('').map((x) => `<b>${x}</b>`).join('')}${'<span></span>'.repeat(25)}</div><div class="muted" id="count">&nbsp;</div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  const LINES = [...[0, 1, 2, 3, 4].map((r) => [0, 1, 2, 3, 4].map((c) => r * 5 + c)), ...[0, 1, 2, 3, 4].map((c) => [0, 1, 2, 3, 4].map((r) => r * 5 + c)), [0, 6, 12, 18, 24], [4, 8, 12, 16, 20]];
  const letter = (n) => 'BINGO'[Math.floor((n - 1) / 15)];
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#res', el).innerHTML = '';
    const r = await play('bingo', { bet: getBet(el) }); const d = r.detail;
    const cells = $$('#card span', el);
    d.card.forEach((n, i) => { cells[i].textContent = i === 12 ? '★' : n; cells[i].className = i === 12 ? 'hit' : ''; });
    const at = new Map(d.card.map((n, i) => [n, i]));
    for (const [k, n] of d.balls.entries()) {
      $('#ball', el).textContent = `${letter(n)} ${n}`; pop($('#ball', el));
      $('#count', el).textContent = `Ball ${k + 1} of ${d.balls.length}`;
      if (at.has(n)) cells[at.get(n)].className = 'hit';
      await sleep(reducedMotion() ? 5 : at.has(n) ? 150 : 55);
    }
    d.lines.forEach((li) => LINES[li].forEach((i) => cells[i].classList.add('line')));
    finish(el, r, d.lines.length ? `🎉 ${d.lines.length} line${d.lines.length > 1 ? 's' : ''}!` : 'No lines this time');
  }));
};

// ---------- Pick 3 ----------
GameUIs.pick3 = (el) => {
  const m = M2().pick3;
  const c = choices(el, 'mode', [['straight', `Straight<small>exact order · ${m.straight}x</small>`], ['box', `Box<small>any order · ${m.box}x</small>`]], 'straight');
  el.innerHTML = layout(`${betInput()}<div><label>Your 3 digits</label><div class="row"><input id="num" class="p3-input" inputmode="numeric" maxlength="3" value="777" autocomplete="off"><button class="btn" id="qp">🎲 Quick pick</button></div></div>
    <div><label>Play type</label>${c.html}</div><button class="btn primary big" id="go">Draw</button>
    <p class="muted" style="font-size:13px">Three balls, each 0–9. <b>Straight</b>: all three in your order (1 in 1,000). <b>Box</b>: your three different digits in any order (6 in 1,000).</p>`,
  `<div class="p3-balls"><span id="b0">?</span><span id="b1">?</span><span id="b2">?</span></div><div class="muted p3-yours" id="yours">&nbsp;</div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  $('#num', el).oninput = (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 3); };
  $('#qp', el).onclick = () => { let s; do { s = String(Math.floor(Math.random() * 1000)).padStart(3, '0'); } while (c.get() === 'box' && new Set(s).size < 3); $('#num', el).value = s; };
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#res', el).innerHTML = '';
    const pick = $('#num', el).value;
    if (!/^\d{3}$/.test(pick)) throw new Error('Pick 3 digits, 0–9');
    const r = await play('pick3', { bet: getBet(el), pick, mode: c.get() }); const d = r.detail;
    $('#yours', el).textContent = `Your pick: ${d.pick} (${d.mode})`;
    for (let k = 0; k < 3; k++) {
      const b = $(`#b${k}`, el);
      if (!reducedMotion()) for (let i = 0; i < 10; i++) { b.textContent = (i * 7 + k * 3) % 10; await sleep(45); }
      b.textContent = d.draw[k]; b.classList.toggle('match', d.mode === 'straight' ? d.draw[k] === d.pick[k] : d.pick.includes(d.draw[k])); pop(b);
    }
    finish(el, r, `Drawn: ${d.draw}`);
  }));
};

// ---------- Shell Game ----------
GameUIs.shell = (el) => {
  const m = M2().shell;
  const c = choices(el, 'pick', [['1', 'Left cup'], ['2', 'Middle cup'], ['3', 'Right cup']], '2');
  el.innerHTML = layout(`${betInput()}<div><label>Where's the ball?</label>${c.html}</div><button class="btn primary big" id="go">Shuffle</button>
    <p class="muted" style="font-size:13px">Three cups, one ball. Guess right for ${m}x.</p>`,
  `<div class="sh-table" id="table">${[1, 2, 3].map((i) => `<div class="sh-spot" data-i="${i}"><div class="sh-cup"></div><div class="sh-ball"></div></div>`).join('')}</div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#res', el).innerHTML = ''; $$('.sh-spot', el).forEach((s) => s.classList.remove('sh-up', 'sh-has', 'sh-mine'));
    const r = await play('shell', { bet: getBet(el), pick: Number(c.get()) }); const d = r.detail;
    const table = $('#table', el);
    if (!reducedMotion()) for (let i = 0; i < d.shuffles; i++) { table.className = 'sh-table swap' + (i % 3); await sleep(170); }
    table.className = 'sh-table';
    $$('.sh-spot', el).forEach((s) => { const i = Number(s.dataset.i); s.classList.toggle('sh-has', i === d.ball); s.classList.toggle('sh-mine', i === d.pick); });
    await sleep(150); $$('.sh-spot', el).forEach((s) => s.classList.add('sh-up'));
    finish(el, r, d.ball === d.pick ? '👀 Found it!' : `The ball was under the ${['', 'left', 'middle', 'right'][d.ball]} cup`);
  }));
};

// ---------- Hot Dice ----------
GameUIs.hotdice = (el) => {
  const tiers = M2().hotdice;
  el.innerHTML = layout(`${betInput()}<button class="btn primary big" id="go">Roll 6 dice</button>
    <div class="paytable">${tiers.map(([min, x], i) => `<span>${min}${tiers[i + 1] ? '–' + (tiers[i + 1][0] - 50) : '+'} pts</span><span>${x}x</span><span></span>`).join('')}</div>
    <p class="muted" style="font-size:13px">Each 1 = 100, each 5 = 50. Three of a kind = face × 100 (three 1s = 1,000), four = double that, five = triple, six = 4×. Three pairs = 750. 1-2-3-4-5-6 = 1,500.</p>`,
  `<div class="hd-dice" id="dice">${'<span class="dice-face">⚀</span>'.repeat(6)}</div><div class="hd-score"><b id="score">0</b><small id="label">points</small></div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el);
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#res', el).innerHTML = ''; $('#score', el).textContent = '…'; $('#label', el).textContent = 'rolling';
    const r = await play('hotdice', { bet: getBet(el) }); const d = r.detail;
    const faces = $$('#dice .dice-face', el);
    if (!reducedMotion()) for (let i = 0; i < 9; i++) { faces.forEach((f, k) => { f.textContent = DIE[1 + ((i + k * 4) * 5) % 6]; f.className = 'dice-face'; }); await sleep(65); }
    const counts = {}; d.dice.forEach((x) => (counts[x] = (counts[x] || 0) + 1));
    faces.forEach((f, k) => { const v = d.dice[k]; f.textContent = DIE[v]; f.className = 'dice-face' + (v === 1 || v === 5 || counts[v] >= 3 || d.score >= 750 ? ' hit' : ''); });
    $('#score', el).textContent = d.score; $('#label', el).textContent = d.label; pop($('#score', el));
    finish(el, r, `${d.label}: ${d.score} points`);
  }));
};

// ---------- Field Goal ----------
GameUIs.fieldgoal = (el) => {
  const m = M2().fieldgoal;
  const c = choices(el, 'pick', Object.keys(m).map((y) => [y, `${y} yards<small>${m[y]}x</small>`]), '35');
  el.innerHTML = layout(`${betInput()}<div><label>Distance</label>${c.html}</div><button class="btn primary big" id="go">Kick it</button>
    <p class="muted" style="font-size:13px">The longer the kick, the bigger the pay. Good from 20 yards 92% of the time, 35: 75%, 50: 50%, 60: 25%.</p>`,
  `<div class="fg-field"><div class="fg-post"><i></i></div><div class="fg-ball" id="ball">🏈</div><div class="fg-yards" id="yards">35 yd</div></div><div class="fg-call" id="call">&nbsp;</div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  $$('[data-group="pick"] [data-v]', el).forEach((b) => b.addEventListener('click', () => { $('#yards', el).textContent = b.dataset.v + ' yd'; }));
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#res', el).innerHTML = ''; $('#call', el).innerHTML = '&nbsp;';
    const ball = $('#ball', el); ball.className = 'fg-ball';
    const r = await play('fieldgoal', { bet: getBet(el), pick: c.get() }); const d = r.detail;
    void ball.offsetWidth; ball.className = 'fg-ball kick ' + (d.good ? 'good' : d.miss.replace(' ', '-'));
    await sleep(reducedMotion() ? 50 : 1300);
    $('#call', el).textContent = d.good ? '🙌 IT\'S GOOD!' : `No good: ${d.miss}`; pop($('#call', el));
    finish(el, r, `${d.yards}-yard try ${d.good ? 'is good' : 'missed'}`);
  }));
};

// ---------- Bowling ----------
GameUIs.bowling = (el) => {
  const m = M2().bowling;
  const c = choices(el, 'pick', [['straight', `Straight ball<small>strike ${m.straight.pays.strike}x · spare ${m.straight.pays.spare}x</small>`], ['hook', `Hook it<small>strike ${m.hook.pays.strike}x · spare ${m.hook.pays.spare}x</small>`]], 'straight');
  const ROWS = [[6, 7, 8, 9], [3, 4, 5], [1, 2], [0]];
  el.innerHTML = layout(`${betInput()}<div><label>Your throw</label>${c.html}</div><button class="btn primary big" id="go">Bowl a frame</button>
    <p class="muted" style="font-size:13px">One frame, two balls. Straight: strike ${Math.round(m.straight.strike * 100)}%, spare ${Math.round(m.straight.spare * 100)}%. Hook: strike ${Math.round(m.hook.strike * 100)}%, spare ${Math.round(m.hook.spare * 100)}%. An open frame pays nothing.</p>`,
  `<div class="bw-lane"><div class="bw-pins" id="pins">${ROWS.map((row) => `<div>${row.map((p) => `<span data-p="${p}"></span>`).join('')}</div>`).join('')}</div><div class="bw-ball" id="ball"></div></div>
   <div class="bw-frame"><span id="f1">&nbsp;</span><span id="f2">&nbsp;</span></div><div class="result" id="res"></div><div id="fair"></div>`);
  wireBet(el); c.wire();
  const roll = async (n, standing) => {
    const ball = $('#ball', el); ball.className = 'bw-ball'; void ball.offsetWidth; ball.className = 'bw-ball roll';
    await sleep(reducedMotion() ? 30 : 750);
    const down = standing.sort(() => Math.random() - 0.5).slice(0, n); // which pins fall is just for show
    down.forEach((p) => $(`[data-p="${p}"]`, el).classList.add('down'));
    return standing.filter((p) => !down.includes(p));
  };
  $('#go', el).onclick = guard(() => busy($('#go', el), async () => {
    $('#res', el).innerHTML = ''; $('#f1', el).innerHTML = '&nbsp;'; $('#f2', el).innerHTML = '&nbsp;'; $$('#pins span', el).forEach((p) => p.classList.remove('down'));
    const r = await play('bowling', { bet: getBet(el), pick: c.get() }); const d = r.detail;
    let standing = await roll(d.first, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    $('#f1', el).textContent = d.first === 10 ? 'X' : d.first || '–';
    if (d.second != null) { await sleep(400); standing = await roll(d.second, standing); $('#f2', el).textContent = d.result === 'spare' ? '/' : d.second || '–'; }
    finish(el, r, { strike: '🎳 STRIKE!', spare: '✨ Spare!', open: `Open frame: ${d.first + d.second} pins` }[d.result]);
  }));
};

// ---------- Hot Hand (basketball, step game) ----------
GameUIs.hoops = (el) => {
  const names = { two: '🏀 Two-pointer', three: '🎯 Three-pointer' };
  mountStep(el, 'hoops', {
    controls: `${betInput()}<button class="btn primary big" id="start">Hit the court</button>
      <div class="stack hidden" id="shots">${Object.keys(names).map((k) => `<button class="btn" data-shot="${k}"></button>`).join('')}</div>
      <button class="btn win big hidden" id="cash">Cash out</button>
      <p class="muted" style="font-size:13px">Up to 8 shots. Two-pointer: 75% make. Three-pointer: 55% make, bigger jump. One miss ends it. Cash out whenever you like.</p>`,
    stage: `<div class="scoreboard"><div><small>POINTS</small><b id="pts">0</b></div><div><small>WIN</small><b id="mult">–</b></div></div>
      <div class="overs" id="log">${'<span>•</span>'.repeat(8)}</div><div class="shot-call" id="call">🏀</div><div class="result" id="res"></div><div id="fair"></div>`,
    render(st, act) {
      const live = st && !st.done;
      $('#start', el).classList.toggle('hidden', !!live); $('#shots', el).classList.toggle('hidden', !live); $('#cash', el).classList.toggle('hidden', !live);
      $('#cash', el).disabled = !live || !st.shots.length; $('#cash', el).onclick = () => act('cashout');
      if (!st) return;
      $('#pts', el).textContent = st.points; $('#mult', el).textContent = st.currentMult ? st.currentMult + 'x' : '–';
      $('#log', el).innerHTML = Array.from({ length: 8 }, (_, i) => { const s = st.shots[i]; return `<span class="${s ? (s.made ? (s.pts === 3 ? 'r6' : 'r4') : 'out') : ''}">${s ? (s.made ? '+' + s.pts : '✗') : '•'}</span>`; }).join('');
      const s = st.shots[st.shots.length - 1];
      $('#call', el).textContent = !s ? '🏀' : !s.made ? '🧱 Brick! Missed.' : s.pts === 3 ? '🔥 SPLASH! Three!' : '✅ Bucket!';
      $('#call', el).className = 'shot-call ' + (s ? 'pop' : '');
      if (live) $$('[data-shot]', el).forEach((x) => { const o = st.options[x.dataset.shot]; x.innerHTML = `${names[x.dataset.shot]} <small>${Math.round((1 - o.miss) * 100)}% make → ${o.next}x</small>`; x.onclick = () => act('shoot', { shot: x.dataset.shot }); });
    },
  });
};
})();
