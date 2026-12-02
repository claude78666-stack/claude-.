'use strict';
// 13-card Points Rummy (2–6 players). Points only; no coins at stake.
const { makeDeck, shuffle, SUITS } = require('./cards');

const MAX_POINTS = 80;

function isJoker(card, wildRank) { return !!card.printed || card.rank === wildRank; }
function cardPoints(card, wildRank) {
  if (isJoker(card, wildRank)) return 0;
  return card.rank === 1 || card.rank > 10 ? 10 : card.rank;
}

// Finds the arrangement of a 13-card hand with the fewest penalty points.
// Rules: at least one pure sequence and at least two sequences in total are
// required; otherwise sets do not count. Jokers fill gaps in sets and sequences.
function solve(cards, wildRank, nodeLimit = 30000) {
  const J = (c) => isJoker(c, wildRank);
  const val = (c) => cardPoints(c, wildRank);
  const jokerIds = new Set(cards.filter(J).map((c) => c.id));
  const jokerCount = jokerIds.size;
  const naturals = cards.filter((c) => !c.printed);

  const cands = [];
  const seen = new Set();
  const push = (m) => {
    const key = m.type + ':' + m.ids.slice().sort().join(',');
    if (seen.has(key)) return;
    seen.add(key);
    cands.push(m);
  };
  for (const suit of SUITS) {
    const byPos = new Map();
    for (const c of naturals) {
      if (c.suit !== suit) continue;
      const positions = c.rank === 1 ? [1, 14] : [c.rank];
      for (const p of positions) {
        if (!byPos.has(p)) byPos.set(p, []);
        byPos.get(p).push(c);
      }
    }
    for (let s = 1; s <= 12; s++) {
      if (!byPos.has(s)) continue;
      for (let e = s + 1; e <= 14; e++) {
        const len = e - s + 1;
        if (len > 13 || !byPos.has(e)) continue;
        for (const variant of [0, 1]) {
          const ids = [];
          for (let p = s; p <= e; p++) {
            const list = byPos.get(p);
            if (list) ids.push((variant ? list[list.length - 1] : list[0]).id);
          }
          // Gaps inside the run, plus jokers added at the end to reach three cards.
          const need = len - ids.length + Math.max(0, 3 - len);
          if (ids.length < 2) continue;
          push({ type: 'run', ids, need, pure: need === 0 });
        }
      }
    }
  }
  for (let rank = 1; rank <= 13; rank++) {
    const bySuit = {};
    for (const c of naturals) if (c.rank === rank) (bySuit[c.suit] = bySuit[c.suit] || []).push(c);
    const suits = Object.keys(bySuit);
    const n = suits.length;
    for (let mask = 1; mask < 1 << n; mask++) {
      const chosen = suits.filter((_, i) => mask & (1 << i));
      if (chosen.length < 2) continue;
      for (const variant of [0, 1]) {
        const ids = chosen.map((s) => (variant ? bySuit[s][bySuit[s].length - 1] : bySuit[s][0]).id);
        push({ type: 'set', ids, need: chosen.length === 2 ? 1 : 0, pure: false });
      }
    }
  }
  cands.sort((a, b) => b.ids.length - a.ids.length);
  const byCard = new Map();
  for (const m of cands) for (const id of m.ids) {
    if (!byCard.has(id)) byCard.set(id, []);
    byCard.get(id).push(m);
  }

  const toCover = cards.filter((c) => !J(c)).sort((a, b) => val(b) - val(a));
  const allNonJokerPoints = toCover.reduce((s, c) => s + val(c), 0);
  let best = null;
  let nodes = 0;

  const used = new Set();
  const melds = [];
  const dead = [];

  function evaluate(needTotal) {
    const jokersFree = jokerCount - [...used].filter((id) => jokerIds.has(id)).length - needTotal;
    if (jokersFree < 0) return;
    const hasPure = melds.some((m) => m.pure);
    const seqCount = melds.filter((m) => m.type === 'run').length;
    let pts;
    if (!hasPure) pts = allNonJokerPoints;
    else if (seqCount < 2) {
      const inPure = new Set(melds.filter((m) => m.pure).flatMap((m) => m.ids));
      pts = toCover.filter((c) => !inPure.has(c.id)).reduce((s, c) => s + val(c), 0);
    } else pts = dead.reduce((s, c) => s + val(c), 0);
    pts = Math.min(MAX_POINTS, pts);
    const valid = hasPure && seqCount >= 2 && dead.length === 0;
    if (!best || pts < best.points || (pts === best.points && valid && !best.valid)) {
      best = { points: pts, valid, melds: melds.slice(), dead: dead.slice(), jokersFree };
    }
  }

  function dfs(k, needTotal, deadSum) {
    if (++nodes > nodeLimit) return;
    if (best && best.points === 0) return;
    if (best && Math.min(MAX_POINTS, deadSum) >= best.points) return;
    while (k < toCover.length && used.has(toCover[k].id)) k++;
    if (k === toCover.length) { evaluate(needTotal); return; }
    const card = toCover[k];
    for (const m of byCard.get(card.id) || []) {
      if (m.ids.some((id) => used.has(id))) continue;
      const jokersInMeld = m.ids.filter((id) => jokerIds.has(id)).length;
      const usedJokers = [...used].filter((id) => jokerIds.has(id)).length;
      if (needTotal + m.need + usedJokers + jokersInMeld > jokerCount) continue;
      for (const id of m.ids) used.add(id);
      melds.push(m);
      dfs(k + 1, needTotal + m.need, deadSum);
      melds.pop();
      for (const id of m.ids) used.delete(id);
    }
    used.add(card.id);
    dead.push(card);
    dfs(k + 1, needTotal, deadSum + val(card));
    dead.pop();
    used.delete(card.id);
  }
  dfs(0, 0, 0);
  if (!best) best = { points: Math.min(MAX_POINTS, allNonJokerPoints), valid: false, melds: [], dead: toCover.slice(), jokersFree: jokerCount };

  // Build display groups, assigning free jokers to melds that need them.
  const usedIds = new Set(best.melds.flatMap((m) => m.ids));
  const freeJokers = cards.filter((c) => J(c) && !usedIds.has(c.id)).map((c) => c.id);
  const groups = best.melds.map((m) => ({ type: m.type, pure: m.pure, ids: [...m.ids, ...freeJokers.splice(0, m.need)] }));
  const firstRun = groups.find((g) => g.type === 'run');
  if (freeJokers.length && firstRun) firstRun.ids.push(...freeJokers.splice(0));
  const deadIds = [...best.dead.map((c) => c.id), ...freeJokers];
  return { valid: best.valid, points: best.points, groups, dead: deadIds };
}

class Rummy {
  constructor({ players }) {
    this.players = players.map((p) => ({ seat: p.seat, name: p.name, hand: [], status: 'playing', points: null, drawn: false, turns: 0 }));
    this.turn = 0;
    this.phase = 'playing';
    this.step = 'draw';
    this.log = [];
    this.result = null;
    this.cache = new Map();
  }

  start() {
    this.deck = shuffle(makeDeck({ decks: 2, printedJokers: 2 }));
    for (let r = 0; r < 13; r++) for (const p of this.players) p.hand.push(this.deck.pop());
    this.wildCard = this.deck.pop();
    this.wildRank = this.wildCard.printed ? 1 : this.wildCard.rank;
    this.open = [this.deck.pop()];
    this.addLog('Cards dealt');
  }

  addLog(t) { this.log.push(t); if (this.log.length > 20) this.log.shift(); }
  idx(seat) { return this.players.findIndex((p) => p.seat === seat); }
  currentSeat() { return this.phase === 'playing' ? this.players[this.turn].seat : null; }
  isOver() { return this.phase === 'ended'; }
  results() { return this.result; }
  activePlayers() { return this.players.filter((p) => p.status === 'playing'); }

  solveHand(hand) {
    const key = hand.map((c) => c.id).sort().join(',');
    if (!this.cache.has(key)) {
      if (this.cache.size > 500) this.cache.clear();
      this.cache.set(key, solve(hand, this.wildRank));
    }
    return this.cache.get(key);
  }

  bestDiscard(hand) {
    let best = null;
    const tried = new Set();
    for (const c of hand) {
      const sig = c.printed ? 'J' : `${c.rank}${c.suit}`;
      if (tried.has(sig)) continue;
      tried.add(sig);
      const rest = hand.filter((x) => x !== c);
      const s = this.solveHand(rest);
      // Never prefer throwing away a joker.
      const score = s.points + (isJoker(c, this.wildRank) ? 50 : 0);
      if (!best || score < best.score) best = { card: c, solved: s, score };
    }
    return best;
  }

  nextTurn() {
    this.step = 'draw';
    const n = this.players.length;
    for (let k = 1; k <= n; k++) {
      const j = (this.turn + k) % n;
      if (this.players[j].status === 'playing') { this.turn = j; return; }
    }
  }

  endGame(winner) {
    this.phase = 'ended';
    for (const p of this.players) {
      if (p === winner) p.points = 0;
      else if (p.status === 'playing') p.points = this.solveHand(p.hand).points;
    }
    this.result = { winners: [winner.seat], points: this.players.map((p) => ({ seat: p.seat, points: p.points })) };
    this.addLog(`${winner.name} wins the round`);
  }

  act(seat, action) {
    if (this.phase !== 'playing') return { error: 'Round is over.' };
    const i = this.idx(seat);
    if (i !== this.turn) return { error: 'Not your turn.' };
    const p = this.players[i];

    if (action.type === 'drop') {
      if (this.step !== 'draw') return { error: 'You can only drop before drawing.' };
      p.status = 'dropped';
      p.points = p.turns === 0 ? 20 : 40;
      this.addLog(`${p.name} dropped (${p.points} points)`);
      const left = this.activePlayers();
      if (left.length === 1) this.endGame(left[0]);
      else this.nextTurn();
      return { ok: true };
    }

    if (action.type === 'draw') {
      if (this.step !== 'draw') return { error: 'You already drew a card.' };
      if (action.from === 'open') {
        const top = this.open[this.open.length - 1];
        if (!top) return { error: 'Open pile is empty.' };
        if (isJoker(top, this.wildRank)) return { error: 'You cannot pick a joker from the open pile.' };
        p.hand.push(this.open.pop());
        this.addLog(`${p.name} picked from the open pile`);
      } else {
        if (!this.deck.length) {
          const top = this.open.pop();
          this.deck = shuffle(this.open);
          this.open = [top];
        }
        p.hand.push(this.deck.pop());
        this.addLog(`${p.name} drew a card`);
      }
      this.step = 'discard';
      return { ok: true };
    }

    if (action.type === 'discard' || action.type === 'declare') {
      if (this.step !== 'discard') return { error: 'Draw a card first.' };
      const ci = p.hand.findIndex((c) => c.id === action.card);
      if (ci < 0) return { error: 'Pick a card from your hand.' };
      const [card] = p.hand.splice(ci, 1);
      this.open.push(card);
      p.turns += 1;
      if (action.type === 'declare') {
        const s = this.solveHand(p.hand);
        if (s.valid) {
          this.addLog(`${p.name} declared`);
          this.endGame(p);
          return { ok: true };
        }
        p.status = 'out';
        p.points = MAX_POINTS;
        this.addLog(`${p.name} made a wrong declaration (${MAX_POINTS} points)`);
        const left = this.activePlayers();
        if (left.length === 1) { this.endGame(left[0]); return { ok: true }; }
        this.nextTurn();
        return { ok: true };
      }
      this.nextTurn();
      return { ok: true };
    }
    return { error: 'Unknown action.' };
  }

  viewFor(seat) {
    const ended = this.phase === 'ended';
    const me = this.players.find((x) => x.seat === seat);
    const view = {
      game: 'rummy',
      phase: this.phase,
      turnSeat: ended ? null : this.players[this.turn].seat,
      step: this.step,
      wildCard: this.wildCard,
      wildRank: this.wildRank,
      openTop: this.open[this.open.length - 1] || null,
      closedCount: this.deck.length,
      players: this.players.map((x) => ({
        seat: x.seat,
        name: x.name,
        status: x.status,
        cardCount: x.hand.length,
        points: x.points,
        hand: ended ? x.hand : null,
        groups: ended && x.status === 'playing' ? this.solveHand(x.hand.length === 13 ? x.hand : x.hand.slice(0, 13)).groups : null
      })),
      log: this.log.slice(-8),
      result: this.result
    };
    if (me && me.status === 'playing' && !ended) {
      const myTurn = this.players[this.turn] === me;
      const sug = me.hand.length === 13 ? this.solveHand(me.hand) : null;
      const bd = me.hand.length === 14 ? this.bestDiscard(me.hand) : null;
      view.me = {
        hand: me.hand,
        myTurn,
        step: myTurn ? this.step : null,
        suggestion: sug ? { groups: sug.groups, dead: sug.dead, points: sug.points, valid: sug.valid } : null,
        bestDiscard: bd ? { card: bd.card.id, points: bd.solved.points, valid: bd.solved.valid, groups: bd.solved.groups, dead: bd.solved.dead } : null,
        canDrop: myTurn && this.step === 'draw'
      };
    }
    return view;
  }

  botAction(seat) {
    const p = this.players[this.idx(seat)];
    if (this.step === 'draw') {
      const top = this.open[this.open.length - 1];
      if (top && !isJoker(top, this.wildRank)) {
        const now = this.solveHand(p.hand).points;
        const withTop = this.bestDiscard([...p.hand, top]);
        if (withTop && withTop.card !== top && withTop.solved.points < now - 2) return { type: 'draw', from: 'open' };
      }
      return { type: 'draw', from: 'closed' };
    }
    const bd = this.bestDiscard(p.hand);
    return { type: bd.solved.valid ? 'declare' : 'discard', card: bd.card.id };
  }

  timeoutAction(seat) {
    if (this.step === 'draw') return { type: 'draw', from: 'closed' };
    const p = this.players[this.idx(seat)];
    return { type: 'discard', card: this.bestDiscard(p.hand).card.id };
  }
}

module.exports = { Rummy, solve, isJoker, cardPoints, MAX_POINTS };
