/* Callbreak against 3 computer players. Free play: no chips, nothing on the server.
   52 cards, spades are always trump, 13 tricks a round, 5 rounds. Bid 1–8; make your bid to score it
   (+0.1 per extra trick), miss it and you lose it. */
Object.assign(GAME_COLORS, { callbreak: ['#0f766e', '#1e3a8a'] });
Object.assign(GAME_ICONS, { callbreak: '♠️' });

const CB_SUITS = ['S', 'H', 'C', 'D']; // hand order: colours alternate
const CB_NAMES = ['You', 'Riya bot', 'Arjun bot', 'Kabir bot']; // seats: bottom, left, top, right (play goes clockwise)
const CB_ROUNDS = 5;

function cbDeck() {
  const d = [];
  for (const s of CB_SUITS) for (let r = 2; r <= 14; r++) d.push({ s, r, id: s + r });
  return shuffleArr(d);
}
// Which play in the trick is winning so far: the highest spade, else the highest card of the suit led.
function cbWinner(trick) {
  let best = 0;
  for (let i = 1; i < trick.length; i++) {
    const a = trick[best].c, b = trick[i].c;
    if ((b.s === a.s && b.r > a.r) || (b.s === 'S' && a.s !== 'S')) best = i;
  }
  return best;
}
// Cards you may play. Follow suit, and beat the winning card if you can. With none of the suit led,
// you must trump with a spade (over-trumping if a spade is already winning, when you can).
function cbLegal(hand, trick) {
  if (!trick.length) return hand.slice();
  const led = trick[0].c.s, win = trick[cbWinner(trick)].c;
  const same = hand.filter((c) => c.s === led);
  if (same.length) {
    if (win.s !== led) return same; // someone trumped: any card of the suit led
    const higher = same.filter((c) => c.r > win.r);
    return higher.length ? higher : same;
  }
  const spades = hand.filter((c) => c.s === 'S');
  if (spades.length) {
    if (win.s !== 'S') return spades;
    const over = spades.filter((c) => c.r > win.r);
    return over.length ? over : hand.slice(); // can't beat the spade: play anything
  }
  return hand.slice();
}
function cbSort(hand) {
  return hand.sort((a, b) => (a.s === b.s ? b.r - a.r : CB_SUITS.indexOf(a.s) - CB_SUITS.indexOf(b.s)));
}
// Bot bid: count likely tricks.
function cbBotBid(hand) {
  const by = (s) => hand.filter((c) => c.s === s);
  let t = 0;
  for (const s of ['H', 'C', 'D']) {
    const cs = by(s), has = (r) => cs.some((c) => c.r === r);
    if (has(14)) t += cs.length <= 5 ? 1 : 0.7;
    if (has(13) && cs.length >= 2 && cs.length <= 5) t += has(14) ? 0.8 : 0.55;
    if (has(12) && cs.length >= 3 && cs.length <= 4 && has(14) && has(13)) t += 0.4;
  }
  const sp = by('S'), hasS = (r) => sp.some((c) => c.r === r);
  if (hasS(14)) t += 1;
  if (hasS(13)) t += sp.length >= 2 ? 0.9 : 0.4;
  if (hasS(12)) t += sp.length >= 3 ? 0.6 : 0.2;
  if (sp.length > 3) t += (sp.length - 3) * 0.75;
  // Short side suits let spades ruff.
  if (sp.length >= 2) for (const s of ['H', 'C', 'D']) { const n = by(s).length; if (n === 0) t += 0.8; else if (n === 1) t += 0.4; }
  return Math.max(1, Math.min(8, Math.round(t)));
}
// Bot play: win cheaply while it still needs tricks, dump low cards once it has its bid.
function cbBotPlay(hand, trick, need, played, seatsLeft) {
  const legal = cbLegal(hand, trick);
  const low = (cs) => cs.slice().sort((a, b) => (a.s === 'S') - (b.s === 'S') || a.r - b.r)[0];
  const isTop = (c) => { for (let r = 14; r > c.r; r--) if (!played.has(c.s + r) && !hand.some((h) => h.s === c.s && h.r === r)) return false; return true; };
  if (!trick.length) {
    if (need > 0) {
      const sure = legal.filter((c) => c.s !== 'S' && isTop(c)).sort((a, b) => b.r - a.r)[0];
      if (sure) return sure;
      const spadeTop = legal.filter((c) => c.s === 'S' && isTop(c))[0];
      if (spadeTop && hand.filter((c) => c.s === 'S').length >= 3) return spadeTop;
    }
    // Lead low from the longest side suit (keeps spades for trumping).
    const side = legal.filter((c) => c.s !== 'S');
    if (side.length) {
      const counts = {}; side.forEach((c) => { counts[c.s] = (counts[c.s] || 0) + 1; });
      const s = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
      return low(side.filter((c) => c.s === s));
    }
    return low(legal);
  }
  const win = trick[cbWinner(trick)].c;
  const beats = (c) => (c.s === win.s ? c.r > win.r : c.s === 'S');
  const winners = legal.filter(beats);
  if (need > 0 && winners.length) {
    if (seatsLeft === 0) return low(winners); // last to play: the cheapest winner is enough
    const led = trick[0].c.s;
    const ledWin = winners.filter((c) => c.s === led);
    if (ledWin.length) { const top = ledWin.filter(isTop); return top.length ? top.sort((a, b) => a.r - b.r)[0] : ledWin.sort((a, b) => b.r - a.r)[0]; }
    return winners.sort((a, b) => a.r - b.r)[0]; // cheapest trump
  }
  // Not trying to win: play the lowest card that won't win, if possible.
  const losers = legal.filter((c) => !beats(c));
  return low(losers.length ? losers : legal);
}

FunGames.callbreak = (el) => {
  let dead = false, hands, bids, won, totals, history, round, dealer, trick, turn, phase, played, busy = false;
  const speed = () => window.cbSpeed || 1; // tests can speed the game up
  const wait = (ms) => new Promise((r) => setTimeout(r, ms * speed()));
  const card = (c, extra = '') => cardHtml(c).replace('class="pcard', `class="pcard ${extra}`);
  const score1 = (b, w) => (w >= b ? b + (w - b) / 10 : -b);
  const f1 = (n) => (n > 0 ? '+' : '') + n.toFixed(1);

  el.innerHTML = `<div class="cb">
    <div class="cb-bar"><span id="cb-round"></span><span class="muted">♠ Spades are trump</span><button class="btn small" id="cb-scores">Scores</button></div>
    <div class="cb-table">
      ${[1, 2, 3].map((p) => `<div class="cb-seat s${p}" data-p="${p}"><span class="cb-av">🤖</span><b>${CB_NAMES[p]}</b><span class="cb-tally" data-tally="${p}"></span><span class="cb-backs" data-backs="${p}"></span></div>`).join('')}
      <div class="cb-trick" id="cb-trick">${[0, 1, 2, 3].map((p) => `<div class="cb-slot t${p}" data-slot="${p}"></div>`).join('')}</div>
      <div class="cb-msg" id="cb-msg"></div>
    </div>
    <div class="cb-me" data-p="0"><b>You</b> <span class="cb-tally" data-tally="0"></span></div>
    <div class="cb-bids hidden" id="cb-bids"><span>Your bid</span><div>${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<button class="btn" data-bid="${n}">${n}</button>`).join('')}</div></div>
    <div class="cb-hand" id="cb-hand"></div>
    <div class="cb-over hidden" id="cb-over"></div>
    <p class="muted cb-help">Follow the suit led and play higher if you can. Out of that suit? You must play a spade. Make your bid to score it, plus 0.1 for each extra trick. Miss it and you lose your bid. 5 rounds.</p>
  </div>`;

  const say = (t) => { $('#cb-msg', el).innerHTML = t; };

  function newGame() {
    totals = [0, 0, 0, 0]; history = []; round = 0; dealer = 3;
    $('#cb-over', el).classList.add('hidden');
    startRound();
  }
  async function startRound() {
    round++; dealer = (dealer + 1) % 4;
    const d = cbDeck();
    hands = [0, 1, 2, 3].map((p) => cbSort(d.slice(p * 13, p * 13 + 13)));
    bids = [null, null, null, null]; won = [0, 0, 0, 0]; trick = []; played = new Set();
    phase = 'bid'; render();
    // Bidding goes clockwise from the player after the dealer.
    for (let i = 1; i <= 4; i++) {
      const p = (dealer + i) % 4;
      if (dead) return;
      if (p === 0) {
        say('Your bid: how many tricks will you win?');
        $('#cb-bids', el).classList.remove('hidden');
        bids[0] = await new Promise((res) => $$('[data-bid]', el).forEach((b) => b.onclick = () => res(Number(b.dataset.bid))));
        $('#cb-bids', el).classList.add('hidden');
      } else {
        say(`${CB_NAMES[p]} is bidding…`);
        await wait(450); if (dead) return;
        bids[p] = cbBotBid(hands[p]);
      }
      render();
    }
    phase = 'play'; turn = (dealer + 1) % 4;
    play();
  }
  async function play() {
    while (!dead) {
      if (trick.length === 4) {
        const w = trick[cbWinner(trick)].p;
        won[w]++;
        render(w);
        say(w === 0 ? '🎉 You win the trick' : `${CB_NAMES[w]} wins the trick`);
        await wait(1000); if (dead) return;
        trick = []; turn = w; render();
        if (hands[0].length === 0) return endRound();
        continue;
      }
      if (turn === 0) { phase = 'you'; say(trick.length ? 'Your turn' : 'Your lead'); render(); return; } // waits for a click
      phase = 'play'; say(`${CB_NAMES[turn]}…`); render();
      await wait(550); if (dead) return;
      const h = hands[turn];
      const c = cbBotPlay(h, trick, bids[turn] - won[turn], played, 3 - trick.length);
      if (!cbLegal(h, trick).some((x) => x.id === c.id)) console.error('Callbreak: a bot played an illegal card', c.id);
      put(turn, c);
    }
  }
  function put(p, c) {
    hands[p] = hands[p].filter((x) => x.id !== c.id);
    trick.push({ p, c }); played.add(c.id);
    turn = (p + 1) % 4;
    render();
  }
  function endRound() {
    const pts = [0, 1, 2, 3].map((p) => score1(bids[p], won[p]));
    pts.forEach((x, p) => { totals[p] = Math.round((totals[p] + x) * 10) / 10; });
    history.push({ bids: bids.slice(), won: won.slice(), pts });
    phase = 'over'; render();
    showScores(round === CB_ROUNDS);
  }
  function table() {
    return `<table class="cb-score"><tr><th>Round</th>${CB_NAMES.map((n, p) => `<th>${p ? esc(n.replace(' bot', '')) : 'You'}</th>`).join('')}</tr>
      ${history.map((h, i) => `<tr><td>${i + 1}</td>${h.pts.map((x, p) => `<td class="${x < 0 ? 'neg' : 'pos'}">${f1(x)}<small>${h.won[p]}/${h.bids[p]}</small></td>`).join('')}</tr>`).join('')}
      <tr class="tot"><td>Total</td>${totals.map((t) => `<td>${t.toFixed(1)}</td>`).join('')}</tr></table>`;
  }
  function showScores(final) {
    const o = $('#cb-over', el);
    let head;
    if (final) {
      const best = Math.max(...totals), winners = [0, 1, 2, 3].filter((p) => totals[p] === best);
      head = winners.includes(0) ? `<div class="cb-trophy">🏆</div><h2>${winners.length > 1 ? 'You tied for the win!' : 'You win!'}</h2>` : `<div class="cb-trophy">🤖</div><h2>${esc(CB_NAMES[winners[0]])} wins</h2>`;
    } else head = `<h2>Round ${round} of ${CB_ROUNDS}</h2><p class="muted">${won[0] >= bids[0] ? `You made your bid of ${bids[0]} ✓` : `You needed ${bids[0]}, took ${won[0]}`}</p>`;
    o.innerHTML = `<div class="cb-panel">${head}${table()}<button class="btn primary big" id="cb-next">${final ? 'Play again' : phase === 'over' ? 'Next round' : 'Back to game'}</button></div>`;
    o.classList.remove('hidden');
    $('#cb-next', o).onclick = () => {
      o.classList.add('hidden');
      if (final) newGame(); else if (phase === 'over') startRound();
    };
  }
  function render(flash) {
    $('#cb-round', el).textContent = `Round ${round}/${CB_ROUNDS}`;
    for (let p = 0; p < 4; p++) {
      const t = $(`[data-tally="${p}"]`, el);
      t.textContent = bids[p] == null ? (phase === 'bid' ? 'bidding…' : '') : `${won[p]}/${bids[p]}`;
      t.classList.toggle('made', bids[p] != null && won[p] >= bids[p]);
      const seat = el.querySelector(`.cb-seat[data-p="${p}"], .cb-me[data-p="${p}"]`);
      seat.classList.toggle('turn', (phase === 'play' || phase === 'you') && turn === p && trick.length < 4);
      seat.classList.toggle('flash', flash === p);
      if (p) $(`[data-backs="${p}"]`, el).textContent = hands[p].length ? `${hands[p].length} cards` : '';
    }
    $$('[data-slot]', el).forEach((s) => {
      const t = trick.find((x) => x.p === Number(s.dataset.slot));
      s.innerHTML = t ? card(t.c, trick.length === 4 && t === trick[cbWinner(trick)] ? 'win' : '') : '';
    });
    const legal = phase === 'you' ? new Set(cbLegal(hands[0], trick).map((c) => c.id)) : null;
    $('#cb-hand', el).innerHTML = hands[0].map((c) => `<button class="cb-c ${legal ? (legal.has(c.id) ? 'ok' : 'no') : ''}" data-id="${c.id}" aria-label="${RANKS[c.r] || c.r} of ${SUITS[c.s]}">${cardHtml(c)}</button>`).join('');
    $$('.cb-c', el).forEach((b) => b.onclick = () => {
      if (phase !== 'you' || busy) return;
      if (!legal.has(b.dataset.id)) {
        const led = trick[0] && trick[0].c.s;
        return toast(led && hands[0].some((c) => c.s === led) ? `Follow ${SUITS[led]} and play higher if you can` : 'You must play a spade ♠ (higher if you can)', 'err');
      }
      busy = true; phase = 'play';
      put(0, hands[0].find((c) => c.id === b.dataset.id));
      busy = false; play();
    });
  }

  $('#cb-scores', el).onclick = () => { if (history.length || phase !== 'over') showScores(false); };
  newGame();
  return () => { dead = true; };
};
