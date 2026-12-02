'use strict';
// Ludo engine for 2–4 players. Server-authoritative dice.
const { randomInt } = require('./cards');

const COLORS = ['red', 'green', 'yellow', 'blue'];
const START = { red: 0, green: 13, yellow: 26, blue: 39 };
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
// Token progress: -1 = in base, 0..50 = main track, 51..55 = home column, 56 = finished.
const FINISH = 56;

function absSquare(color, progress) {
  return progress >= 0 && progress <= 50 ? (START[color] + progress) % 52 : null;
}

class Ludo {
  constructor({ players }) {
    const colorsFor = players.length === 2 ? ['red', 'yellow'] : COLORS.slice(0, players.length);
    this.players = players.map((p, i) => ({ seat: p.seat, name: p.name, color: colorsFor[i], tokens: [-1, -1, -1, -1], finished: false }));
    this.turn = 0;
    this.dice = null;
    this.rolled = false;
    this.sixes = 0;
    this.phase = 'playing';
    this.log = [];
    this.result = null;
    this.lastMove = null;
  }

  start() { this.addLog('Game started'); }
  addLog(t) { this.log.push(t); if (this.log.length > 20) this.log.shift(); }
  idx(seat) { return this.players.findIndex((p) => p.seat === seat); }
  currentSeat() { return this.phase === 'playing' ? this.players[this.turn].seat : null; }
  isOver() { return this.phase === 'ended'; }
  results() { return this.result; }

  movable(p, dice) {
    const out = [];
    p.tokens.forEach((t, i) => {
      if (t === -1) { if (dice === 6) out.push(i); }
      else if (t < FINISH && t + dice <= FINISH) out.push(i);
    });
    return out;
  }

  nextTurn() {
    this.dice = null;
    this.rolled = false;
    this.sixes = 0;
    const n = this.players.length;
    for (let k = 1; k <= n; k++) {
      const j = (this.turn + k) % n;
      if (!this.players[j].finished) { this.turn = j; return; }
    }
  }

  act(seat, action) {
    if (this.phase !== 'playing') return { error: 'Game is over.' };
    const i = this.idx(seat);
    if (i !== this.turn) return { error: 'Not your turn.' };
    const p = this.players[i];

    if (action.type === 'roll') {
      if (this.rolled) return { error: 'Move a token first.' };
      const dice = randomInt(6) + 1;
      this.dice = dice;
      this.rolled = true;
      if (dice === 6) this.sixes += 1;
      this.addLog(`${p.name} rolled ${dice}`);
      if (this.sixes === 3) {
        this.addLog(`${p.name} rolled three sixes · turn lost`);
        this.nextTurn();
        return { ok: true };
      }
      if (this.movable(p, dice).length === 0) {
        this.nextTurn();
      }
      return { ok: true };
    }

    if (action.type === 'move') {
      if (!this.rolled) return { error: 'Roll the dice first.' };
      const t = Number(action.token);
      if (!this.movable(p, this.dice).includes(t)) return { error: 'That token cannot move.' };
      const from = p.tokens[t];
      const to = from === -1 ? 0 : from + this.dice;
      p.tokens[t] = to;
      this.lastMove = { color: p.color, token: t, from, to };
      let bonus = this.dice === 6;
      const sq = absSquare(p.color, to);
      if (sq !== null && !SAFE.has(sq)) {
        for (const o of this.players) {
          if (o === p) continue;
          o.tokens.forEach((ot, oi) => {
            if (absSquare(o.color, ot) === sq) {
              o.tokens[oi] = -1;
              bonus = true;
              this.addLog(`${p.name} captured ${o.name}'s token`);
            }
          });
        }
      }
      if (to === FINISH) {
        bonus = true;
        this.addLog(`${p.name} brought a token home`);
        if (p.tokens.every((x) => x === FINISH)) {
          p.finished = true;
          this.phase = 'ended';
          this.result = { winners: [p.seat] };
          this.addLog(`${p.name} wins!`);
          return { ok: true };
        }
      }
      if (bonus) { this.dice = null; this.rolled = false; }
      else this.nextTurn();
      return { ok: true };
    }
    return { error: 'Unknown action.' };
  }

  viewFor(seat) {
    const cur = this.players[this.turn];
    const view = {
      game: 'ludo',
      phase: this.phase,
      turnSeat: this.phase === 'playing' ? cur.seat : null,
      dice: this.dice,
      rolled: this.rolled,
      players: this.players.map((p) => ({ seat: p.seat, name: p.name, color: p.color, tokens: p.tokens.slice(), home: p.tokens.filter((x) => x === FINISH).length })),
      lastMove: this.lastMove,
      log: this.log.slice(-8),
      result: this.result
    };
    if (this.phase === 'playing' && cur.seat === seat) {
      view.me = { myTurn: true, canRoll: !this.rolled, movable: this.rolled ? this.movable(cur, this.dice) : [] };
    }
    return view;
  }

  botAction(seat) {
    const p = this.players[this.idx(seat)];
    if (!this.rolled) return { type: 'roll' };
    const options = this.movable(p, this.dice);
    if (!options.length) return null;
    let best = options[0];
    let bestScore = -Infinity;
    for (const t of options) {
      const from = p.tokens[t];
      const to = from === -1 ? 0 : from + this.dice;
      const sq = absSquare(p.color, to);
      let score = to; // prefer progress
      if (to === FINISH) score += 100;
      if (from === -1) score += 40;
      if (sq !== null && !SAFE.has(sq) && this.players.some((o) => o !== p && o.tokens.some((ot) => absSquare(o.color, ot) === sq))) score += 80;
      if (sq !== null && SAFE.has(sq)) score += 10;
      if (to > 50) score += 20;
      if (score > bestScore) { bestScore = score; best = t; }
    }
    return { type: 'move', token: best };
  }

  timeoutAction(seat) { return this.botAction(seat); }
}

module.exports = { Ludo, absSquare, SAFE, START, FINISH };
