'use strict';
// Teen Patti (3-card) round engine. Server-authoritative; chips are play coins only.
const { makeDeck, shuffle, randomInt } = require('./cards');

const CATEGORY_NAMES = ['', 'High card', 'Pair', 'Colour', 'Sequence', 'Pure sequence', 'Trail'];

function cardValue(rank) { return rank === 1 ? 14 : rank; }

// Returns { cat, key } where higher cat wins, then key compared lexicographically.
function evaluateHand(hand) {
  const vals = hand.map((c) => cardValue(c.rank)).sort((a, b) => b - a);
  const sameSuit = hand.every((c) => c.suit === hand[0].suit);
  const [a, b, c] = vals;
  let seqHigh = 0;
  if (a === 14 && b === 13 && c === 12) seqHigh = 16; // A-K-Q, highest
  else if (a === 14 && b === 3 && c === 2) seqHigh = 15; // A-2-3, second highest
  else if (a - 1 === b && b - 1 === c) seqHigh = a;
  if (a === b && b === c) return { cat: 6, key: [a] };
  if (seqHigh && sameSuit) return { cat: 5, key: [seqHigh] };
  if (seqHigh) return { cat: 4, key: [seqHigh] };
  if (sameSuit) return { cat: 3, key: vals };
  if (a === b || b === c) {
    const pair = b;
    const kicker = a === b ? c : a;
    return { cat: 2, key: [pair, kicker] };
  }
  return { cat: 1, key: vals };
}

function compareHands(h1, h2) {
  const e1 = evaluateHand(h1);
  const e2 = evaluateHand(h2);
  if (e1.cat !== e2.cat) return e1.cat - e2.cat;
  for (let i = 0; i < Math.max(e1.key.length, e2.key.length); i++) {
    const d = (e1.key[i] || 0) - (e2.key[i] || 0);
    if (d) return d;
  }
  return 0;
}

class TeenPatti {
  constructor({ players, options = {}, wallet }) {
    this.boot = options.boot || 100;
    this.maxPot = this.boot * 256;
    this.wallet = wallet;
    this.players = players.map((p) => ({ seat: p.seat, name: p.name, hand: [], status: 'blind', invested: 0 }));
    this.dealer = (options.dealerIndex || 0) % this.players.length;
    this.pot = 0;
    this.stake = this.boot;
    this.turn = 0;
    this.phase = 'playing';
    this.log = [];
    this.result = null;
    this.betCount = 0;
  }

  start() {
    const deck = shuffle(makeDeck());
    for (const p of this.players) {
      this.wallet.debit(p.seat, this.boot, 'teen patti boot');
      p.invested += this.boot;
      this.pot += this.boot;
      p.hand = [deck.pop(), deck.pop(), deck.pop()];
    }
    this.turn = (this.dealer + 1) % this.players.length;
    this.addLog(`New round · boot ${this.boot}`);
  }

  addLog(text) {
    this.log.push(text);
    if (this.log.length > 20) this.log.shift();
  }

  idx(seat) { return this.players.findIndex((p) => p.seat === seat); }
  active() { return this.players.filter((p) => p.status !== 'packed'); }
  currentSeat() { return this.phase === 'playing' ? this.players[this.turn].seat : null; }
  isOver() { return this.phase === 'ended'; }

  betAmount(p, raise) {
    const base = p.status === 'seen' ? this.stake * 2 : this.stake;
    return raise ? base * 2 : base;
  }

  advance() {
    const n = this.players.length;
    for (let i = 1; i <= n; i++) {
      const j = (this.turn + i) % n;
      if (this.players[j].status !== 'packed') { this.turn = j; return; }
    }
  }

  act(seat, action) {
    if (this.phase !== 'playing') return { error: 'Round is over.' };
    const i = this.idx(seat);
    if (i < 0) return { error: 'You are not in this round.' };
    const p = this.players[i];
    if (p.status === 'packed') return { error: 'You have packed.' };
    const type = action && action.type;

    if (type === 'see') {
      if (p.status !== 'blind') return { error: 'Already seen.' };
      p.status = 'seen';
      this.addLog(`${p.name} saw their cards`);
      return { ok: true };
    }
    if (type === 'pack') {
      p.status = 'packed';
      this.addLog(`${p.name} packed`);
      if (this.turn === i) this.advance();
      this.checkLastStanding();
      return { ok: true };
    }
    if (this.turn !== i) return { error: 'Not your turn.' };

    if (type === 'chaal' || type === 'raise') {
      const raise = type === 'raise';
      const amt = this.betAmount(p, raise);
      if (!this.wallet.canAfford(seat, amt)) return { error: 'Not enough coins.' };
      this.wallet.debit(seat, amt, 'teen patti bet');
      p.invested += amt;
      this.pot += amt;
      this.betCount += 1;
      if (raise) this.stake *= 2;
      this.addLog(`${p.name} ${raise ? 'raised' : 'chaal'} ${amt}${p.status === 'blind' ? ' (blind)' : ''}`);
      if (this.pot >= this.maxPot) {
        this.addLog('Pot limit reached · showdown');
        this.showdown(this.active());
      } else {
        this.advance();
      }
      return { ok: true };
    }

    if (type === 'show') {
      const act = this.active();
      if (act.length !== 2) return { error: 'Show is allowed only when two players are left.' };
      const amt = this.betAmount(p, false);
      if (!this.wallet.canAfford(seat, amt)) return { error: 'Not enough coins.' };
      this.wallet.debit(seat, amt, 'teen patti show');
      p.invested += amt;
      this.pot += amt;
      const other = act.find((x) => x !== p);
      this.addLog(`${p.name} asked for a show`);
      const cmp = compareHands(p.hand, other.hand);
      // On an exact tie the player who asked for the show loses.
      this.finish(cmp > 0 ? [p] : [other], [p, other]);
      return { ok: true };
    }
    return { error: 'Unknown action.' };
  }

  checkLastStanding() {
    const act = this.active();
    if (act.length === 1 && this.phase === 'playing') this.finish(act, []);
  }

  showdown(contenders) {
    let best = [contenders[0]];
    for (const p of contenders.slice(1)) {
      const cmp = compareHands(p.hand, best[0].hand);
      if (cmp > 0) best = [p];
      else if (cmp === 0) best.push(p);
    }
    this.finish(best, contenders);
  }

  finish(winners, revealed) {
    this.phase = 'ended';
    const share = Math.floor(this.pot / winners.length);
    for (const w of winners) this.wallet.credit(w.seat, share, 'teen patti win');
    this.revealed = new Set(revealed.map((p) => p.seat));
    for (const w of winners) this.revealed.add(w.seat);
    const names = winners.map((w) => w.name).join(' and ');
    const how = revealed.length ? ` with ${CATEGORY_NAMES[evaluateHand(winners[0].hand).cat]}` : ' (everyone else packed)';
    this.addLog(`${names} won ${share}${how}`);
    this.result = { winners: winners.map((w) => w.seat), pot: this.pot, share };
  }

  results() { return this.result; }

  viewFor(seat) {
    const ended = this.phase === 'ended';
    const me = this.players.find((p) => p.seat === seat);
    const players = this.players.map((p, i) => {
      const showCards = (p.seat === seat && p.status === 'seen') || (ended && this.revealed.has(p.seat)) || (p.seat === seat && ended);
      return {
        seat: p.seat,
        name: p.name,
        status: p.status,
        invested: p.invested,
        isTurn: !ended && i === this.turn,
        cards: showCards ? p.hand : null,
        handName: showCards ? CATEGORY_NAMES[evaluateHand(p.hand).cat] : null
      };
    });
    const view = {
      game: 'teenpatti',
      phase: this.phase,
      pot: this.pot,
      stake: this.stake,
      boot: this.boot,
      maxPot: this.maxPot,
      players,
      log: this.log.slice(-8),
      result: this.result
    };
    if (me && !ended && me.status !== 'packed') {
      const myTurn = this.players[this.turn] === me;
      view.me = {
        status: me.status,
        myTurn,
        chaal: this.betAmount(me, false),
        raise: this.betAmount(me, true),
        canShow: myTurn && this.active().length === 2
      };
    }
    return view;
  }

  botAction(seat) {
    const p = this.players[this.idx(seat)];
    if (!p || p.status === 'packed') return null;
    if (p.status === 'blind' && (this.betCount >= this.players.length || randomInt(100) < 35)) return { type: 'see' };
    if (p.status === 'blind') return { type: 'chaal' };
    const ev = evaluateHand(p.hand);
    const strong = ev.cat >= 3 || (ev.cat === 2 && ev.key[0] >= 10);
    const decent = ev.cat >= 2 || ev.key[0] >= 13;
    if (!this.wallet.canAfford(seat, this.betAmount(p, false))) return { type: 'pack' };
    if (this.active().length === 2 && (strong || (decent && this.betCount > 6))) return { type: 'show' };
    if (strong && randomInt(100) < 30 && this.wallet.canAfford(seat, this.betAmount(p, true))) return { type: 'raise' };
    if (decent || randomInt(100) < 15) return { type: 'chaal' };
    return { type: 'pack' };
  }

  timeoutAction() { return { type: 'pack' }; }
}

module.exports = { TeenPatti, evaluateHand, compareHands, CATEGORY_NAMES };
