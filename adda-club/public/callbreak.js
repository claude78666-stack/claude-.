/* Cutthroat Spades against 3 computer players. Free play: no chips, nothing on the server.
   Everyone plays for themselves. 52 cards, spades are always trump, 13 tricks a hand.
   Bid 0 (Nil) to 13. Make your bid: 10 points a trick + 1 per extra trick ("bag"); every 10 bags costs 100.
   Miss it: lose 10 points a trick. Nil: +50 if you take no tricks, −50 if you take any.
   First to 250 at the end of a hand wins, or the leader after 8 hands. */
Object.assign(GAME_COLORS, { spades: ['#0f766e', '#1e3a8a'] });
Object.assign(GAME_ICONS, { spades: '♠️' });

const SP_SUITS = ['S', 'H', 'C', 'D']; // hand order: colors alternate
const SP_NAMES = ['You', 'Mike', 'Emma', 'Jake']; // seats: bottom, left, top, right (play goes clockwise)
const SP_MAX_HANDS = 8, SP_TARGET = 250;

function spDeck() {
  const d = [];
  for (const s of SP_SUITS) for (let r = 2; r <= 14; r++) d.push({ s, r, id: s + r });
  return shuffleArr(d);
}
// Which play in the trick is winning so far: the highest spade, else the highest card of the suit led.
function spWinner(trick) {
  let best = 0;
  for (let i = 1; i < trick.length; i++) {
    const a = trick[best].c, b = trick[i].c;
    if ((b.s === a.s && b.r > a.r) || (b.s === 'S' && a.s !== 'S')) best = i;
  }
  return best;
}
// Cards you may play. Follow suit if you can; otherwise anything.
// Leading: no spades until spades are broken, unless you only have spades.
function spLegal(hand, trick, broken) {
  if (!trick.length) {
    if (broken) return hand.slice();
    const side = hand.filter((c) => c.s !== 'S');
    return side.length ? side : hand.slice();
  }
  const same = hand.filter((c) => c.s === trick[0].c.s);
  return same.length ? same : hand.slice();
}
function spSort(hand) {
  return hand.sort((a, b) => (a.s === b.s ? b.r - a.r : SP_SUITS.indexOf(a.s) - SP_SUITS.indexOf(b.s)));
}
// One hand's score. bags = bags carried in; every 10 bags costs 100 points.
function spScore(bid, won, bags) {
  if (bid === 0) return { pts: won === 0 ? 50 : -50, bags, penalty: 0 };
  if (won < bid) return { pts: -10 * bid, bags, penalty: 0 };
  let b = bags + (won - bid), penalty = 0;
  while (b >= 10) { b -= 10; penalty += 100; }
  return { pts: 10 * bid + (won - bid) - penalty, bags: b, penalty };
}
// Bot bid: count likely tricks. A very weak hand bids Nil.
function spBotBid(hand) {
  const by = (s) => hand.filter((c) => c.s === s);
  let t = 0;
  for (const s of ['H', 'C', 'D']) {
    const cs = by(s), has = (r) => cs.some((c) => c.r === r);
    if (has(14)) t += cs.length <= 5 ? 0.95 : 0.6;
    if (has(13) && cs.length >= 2 && cs.length <= 5) t += has(14) ? 0.75 : 0.5;
  }
  const sp = by('S'), hasS = (r) => sp.some((c) => c.r === r);
  if (hasS(14)) t += 1;
  if (hasS(13)) t += sp.length >= 2 ? 0.9 : 0.35;
  if (hasS(12)) t += sp.length >= 3 ? 0.6 : 0.15;
  if (sp.length > 3) t += (sp.length - 3) * 0.7;
  if (sp.length >= 2) for (const s of ['H', 'C', 'D']) { const n = by(s).length; if (n === 0) t += 0.6; else if (n === 1) t += 0.3; }
  const highs = hand.filter((c) => c.r >= 12).length, bigSpade = sp.some((c) => c.r >= 11);
  if (t < 0.9 && !bigSpade && sp.length <= 3 && highs <= 1) return 0; // Nil
  return Math.max(1, Math.min(13, Math.round(t)));
}
// Bot play. need = tricks still needed (≤ 0 once the bid is made); nil = bid 0 and still clean.
function spBotPlay(hand, trick, { need, nil, broken, played, seatsLeft }) {
  const legal = spLegal(hand, trick, broken);
  const lowFirst = (cs) => cs.slice().sort((a, b) => (a.s === 'S') - (b.s === 'S') || a.r - b.r);
  const highFirst = (cs) => cs.slice().sort((a, b) => (b.s === 'S') - (a.s === 'S') || b.r - a.r);
  const isTop = (c) => { for (let r = 14; r > c.r; r--) if (!played.has(c.s + r) && !hand.some((h) => h.s === c.s && h.r === r)) return false; return true; };
  if (!trick.length) {
    if (nil || need <= 0) return lowFirst(legal)[0]; // lead low: hard to win, no bags
    const sure = legal.filter((c) => c.s !== 'S' && isTop(c)).sort((a, b) => b.r - a.r)[0];
    if (sure) return sure;
    const spadeTop = legal.find((c) => c.s === 'S' && isTop(c));
    if (spadeTop && hand.filter((c) => c.s === 'S').length >= 3) return spadeTop;
    // Lead low from the longest side suit, keeping spades for trumping.
    const side = legal.filter((c) => c.s !== 'S');
    if (side.length) {
      const counts = {}; side.forEach((c) => { counts[c.s] = (counts[c.s] || 0) + 1; });
      const s = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
      return lowFirst(side.filter((c) => c.s === s))[0];
    }
    return lowFirst(legal)[0];
  }
  const win = trick[spWinner(trick)].c;
  const beats = (c) => (c.s === win.s ? c.r > win.r : c.s === 'S');
  const winners = legal.filter(beats), losers = legal.filter((c) => !beats(c));
  if (nil || need <= 0) {
    // Duck: throw the highest card that still loses (sheds danger cards), else the cheapest winner.
    if (losers.length) return highFirst(losers)[0];
    return lowFirst(winners)[0];
  }
  if (winners.length) {
    if (seatsLeft === 0) return lowFirst(winners)[0]; // last to play: the cheapest winner is enough
    const ledWin = winners.filter((c) => c.s === trick[0].c.s);
    if (ledWin.length) { const top = ledWin.filter(isTop); return top.length ? top.sort((a, b) => a.r - b.r)[0] : ledWin.sort((a, b) => b.r - a.r)[0]; }
    return winners.sort((a, b) => a.r - b.r)[0]; // cheapest trump
  }
  return lowFirst(legal)[0];
}

FunGames.spades = (el) => {
  let dead = false, hands, bids, won, totals, bags, history, handNo, dealer, trick, turn, phase, played, broken, busy = false;
  const speed = () => window.spSpeed || window.cbSpeed || 1; // tests can speed the game up
  const wait = (ms) => new Promise((r) => setTimeout(r, ms * speed()));
  const card = (c, extra = '') => cardHtml(c).replace('class="pcard', `class="pcard ${extra}`);
  const sgn = (n) => (n > 0 ? '+' : '') + n;
  const bidLabel = (b) => (b === 0 ? 'Nil' : b);

  el.innerHTML = `<div class="cb">
    <div class="cb-bar"><span id="cb-round"></span><span class="muted" id="cb-broken">♠ Spades are trump</span><button class="btn small" id="cb-scores">Scores</button></div>
    <div class="cb-table">
      ${[1, 2, 3].map((p) => `<div class="cb-seat s${p}" data-p="${p}"><span class="cb-av">🤖</span><b>${SP_NAMES[p]}</b><span class="cb-tally" data-tally="${p}"></span><span class="cb-backs" data-backs="${p}"></span></div>`).join('')}
      <div class="cb-trick" id="cb-trick">${[0, 1, 2, 3].map((p) => `<div class="cb-slot t${p}" data-slot="${p}"></div>`).join('')}</div>
      <div class="cb-msg" id="cb-msg"></div>
    </div>
    <div class="cb-me" data-p="0"><b>You</b> <span class="cb-tally" data-tally="0"></span><span class="cb-pts" id="cb-mypts"></span></div>
    <div class="cb-bids hidden" id="cb-bids"><span>Your bid: how many tricks?</span>
      <div>${[0, 1, 2, 3, 4, 5, 6, 7].map((n) => `<button class="btn ${n === 0 ? 'nil' : ''}" data-bid="${n}">${bidLabel(n)}</button>`).join('')}<button class="btn more" id="cb-more" aria-expanded="false">More</button></div>
      <div class="cb-more hidden" id="cb-more-row">${[8, 9, 10, 11, 12, 13].map((n) => `<button class="btn" data-bid="${n}">${n}</button>`).join('')}</div></div>
    <div class="cb-hand" id="cb-hand"></div>
    <div class="cb-over hidden" id="cb-over"></div>
    <p class="muted cb-help">Every player for themselves. Follow suit if you can; if you can't, play any card. Spades always win, but you can't lead a spade until one has been played. Make your bid for 10 points a trick, plus 1 point per extra trick (10 extras cost 100). Miss it and lose 10 a trick. <b>Nil</b> = bid zero: +50 if you take no tricks, −50 if you take any. First to ${SP_TARGET} wins.</p>
  </div>`;

  const say = (t) => { $('#cb-msg', el).innerHTML = t; };
  $('#cb-more', el).onclick = () => { const r = $('#cb-more-row', el); r.classList.toggle('hidden'); $('#cb-more', el).setAttribute('aria-expanded', !r.classList.contains('hidden')); };

  function newGame() {
    totals = [0, 0, 0, 0]; bags = [0, 0, 0, 0]; history = []; handNo = 0; dealer = 3;
    $('#cb-over', el).classList.add('hidden');
    startHand();
  }
  async function startHand() {
    handNo++; dealer = (dealer + 1) % 4;
    const d = spDeck();
    hands = [0, 1, 2, 3].map((p) => spSort(d.slice(p * 13, p * 13 + 13)));
    bids = [null, null, null, null]; won = [0, 0, 0, 0]; trick = []; played = new Set(); broken = false;
    phase = 'bid'; render();
    // Bidding goes clockwise from the player after the dealer.
    for (let i = 1; i <= 4; i++) {
      const p = (dealer + i) % 4;
      if (dead) return;
      if (p === 0) {
        say('Your bid: how many tricks will you take?');
        $('#cb-bids', el).classList.remove('hidden');
        bids[0] = await new Promise((res) => $$('[data-bid]', el).forEach((b) => b.onclick = () => res(Number(b.dataset.bid))));
        $('#cb-bids', el).classList.add('hidden'); $('#cb-more-row', el).classList.add('hidden');
      } else {
        say(`${SP_NAMES[p]} is bidding…`);
        await wait(450); if (dead) return;
        bids[p] = spBotBid(hands[p]);
      }
      render();
    }
    phase = 'play'; turn = (dealer + 1) % 4;
    play();
  }
  async function play() {
    while (!dead) {
      if (trick.length === 4) {
        const w = trick[spWinner(trick)].p;
        won[w]++;
        render(w);
        say(w === 0 ? '🎉 You take the trick' : `${SP_NAMES[w]} takes the trick`);
        await wait(1000); if (dead) return;
        trick = []; turn = w; render();
        if (hands[0].length === 0) return endHand();
        continue;
      }
      if (turn === 0) { phase = 'you'; say(trick.length ? 'Your turn' : 'Your lead'); render(); return; } // waits for a click
      phase = 'play'; say(`${SP_NAMES[turn]}…`); render();
      await wait(550); if (dead) return;
      const h = hands[turn];
      const c = spBotPlay(h, trick, { need: bids[turn] - won[turn], nil: bids[turn] === 0 && won[turn] === 0, broken, played, seatsLeft: 3 - trick.length });
      if (!spLegal(h, trick, broken).some((x) => x.id === c.id)) console.error('Spades: a bot played an illegal card', c.id);
      put(turn, c);
    }
  }
  function put(p, c) {
    hands[p] = hands[p].filter((x) => x.id !== c.id);
    trick.push({ p, c }); played.add(c.id);
    if (c.s === 'S') broken = true;
    turn = (p + 1) % 4;
    render();
  }
  function endHand() {
    const res = [0, 1, 2, 3].map((p) => spScore(bids[p], won[p], bags[p]));
    res.forEach((r, p) => { totals[p] += r.pts; bags[p] = r.bags; });
    history.push({ bids: bids.slice(), won: won.slice(), res });
    phase = 'over'; render();
    showScores(handNo >= SP_MAX_HANDS || Math.max(...totals) >= SP_TARGET);
  }
  function table() {
    return `<table class="cb-score"><tr><th>Hand</th>${SP_NAMES.map((n) => `<th>${esc(n)}</th>`).join('')}</tr>
      ${history.map((h, i) => `<tr><td>${i + 1}</td>${h.res.map((r, p) => `<td class="${r.pts < 0 ? 'neg' : 'pos'}">${sgn(r.pts)}<small>${h.won[p]}/${bidLabel(h.bids[p])}${r.penalty ? ' · −100 bags' : ''}</small></td>`).join('')}</tr>`).join('')}
      <tr class="tot"><td>Total</td>${totals.map((t) => `<td>${t}</td>`).join('')}</tr>
      <tr class="bags"><td>Bags</td>${bags.map((b) => `<td>${b}</td>`).join('')}</tr></table>`;
  }
  function showScores(final) {
    const o = $('#cb-over', el);
    let head;
    if (final) {
      const best = Math.max(...totals), winners = [0, 1, 2, 3].filter((p) => totals[p] === best);
      head = winners.includes(0) ? `<div class="cb-trophy">🏆</div><h2>${winners.length > 1 ? 'You tied for the win!' : 'You win!'}</h2>` : `<div class="cb-trophy">🤖</div><h2>${esc(SP_NAMES[winners[0]])} wins</h2>`;
    } else {
      const r = history.length ? history[history.length - 1].res[0] : null;
      const mine = !r ? '' : bids[0] === 0 ? (won[0] === 0 ? 'Nil made: +50 ✓' : `Nil broken: you took ${won[0]}`)
        : won[0] >= bids[0] ? `You made your bid of ${bids[0]} ✓${won[0] > bids[0] ? ` (${won[0] - bids[0]} bag${won[0] - bids[0] > 1 ? 's' : ''})` : ''}` : `You needed ${bids[0]}, took ${won[0]}`;
      head = `<h2>Hand ${handNo}</h2><p class="muted">${phase === 'over' ? mine : `First to ${SP_TARGET}, or the leader after ${SP_MAX_HANDS} hands`}</p>`;
    }
    o.innerHTML = `<div class="cb-panel">${head}${table()}<button class="btn primary big" id="cb-next">${final ? 'Play again' : phase === 'over' ? 'Next hand' : 'Back to game'}</button></div>`;
    o.classList.remove('hidden');
    $('#cb-next', o).onclick = () => {
      o.classList.add('hidden');
      if (final) newGame(); else if (phase === 'over') startHand();
    };
  }
  function render(flash) {
    $('#cb-round', el).textContent = `Hand ${handNo}/${SP_MAX_HANDS}`;
    $('#cb-broken', el).textContent = broken ? '♠ Spades broken' : '♠ Spades are trump';
    $('#cb-mypts', el).textContent = `${totals[0]} pts`;
    for (let p = 0; p < 4; p++) {
      const t = $(`[data-tally="${p}"]`, el);
      t.textContent = bids[p] == null ? (phase === 'bid' ? 'bidding…' : '') : `${won[p]}/${bidLabel(bids[p])}`;
      t.classList.toggle('made', bids[p] != null && (bids[p] === 0 ? false : won[p] >= bids[p]));
      t.classList.toggle('bust', bids[p] === 0 && won[p] > 0);
      const seat = el.querySelector(`.cb-seat[data-p="${p}"], .cb-me[data-p="${p}"]`);
      seat.classList.toggle('turn', (phase === 'play' || phase === 'you') && turn === p && trick.length < 4);
      seat.classList.toggle('flash', flash === p);
      if (p) $(`[data-backs="${p}"]`, el).textContent = `${totals[p]} pts${hands[p].length ? ` · ${hands[p].length} cards` : ''}`;
    }
    $$('[data-slot]', el).forEach((s) => {
      const t = trick.find((x) => x.p === Number(s.dataset.slot));
      s.innerHTML = t ? card(t.c, trick.length === 4 && t === trick[spWinner(trick)] ? 'win' : '') : '';
    });
    const legal = phase === 'you' ? new Set(spLegal(hands[0], trick, broken).map((c) => c.id)) : null;
    $('#cb-hand', el).innerHTML = hands[0].map((c) => `<button class="cb-c ${legal ? (legal.has(c.id) ? 'ok' : 'no') : ''}" data-id="${c.id}" aria-label="${RANKS[c.r] || c.r} of ${SUITS[c.s]}">${cardHtml(c)}</button>`).join('');
    $$('.cb-c', el).forEach((b) => b.onclick = () => {
      if (phase !== 'you' || busy) return;
      if (!legal.has(b.dataset.id)) return toast(trick.length ? `Follow suit: play a ${SUITS[trick[0].c.s]} card` : "Spades aren't broken yet. Lead another suit.", 'err');
      busy = true; phase = 'play';
      put(0, hands[0].find((c) => c.id === b.dataset.id));
      busy = false; play();
    });
  }

  $('#cb-scores', el).onclick = () => { if (history.length || phase !== 'over') showScores(false); };
  newGame();
  return () => { dead = true; };
};
window.SpadesRules = { spLegal, spWinner, spScore, spBotBid, spBotPlay };
