'use strict';
// Game tables: seating, bots, turn timers and personalised state broadcasts.
const crypto = require('node:crypto');
const { ENGINES } = require('./games/catalog');

const TURN_SECONDS = 30;
const BOT_NAMES = ['Asha', 'Dev', 'Ira', 'Kiran', 'Neel', 'Tara', 'Vik', 'Zara'];
const BOT_COLORS = ['#0B7285', '#7B3FD1', '#B4235A', '#4D7C0F', '#C2410C'];
const BOOTS = [50, 100, 500, 1000];

function createTableManager({ io, db }) {
  const tables = new Map();
  const q = {
    coins: db.prepare('SELECT coins FROM users WHERE id = ?'),
    addCoins: db.prepare('UPDATE users SET coins = coins + ? WHERE id = ? AND coins + ? >= 0'),
    ledger: db.prepare('INSERT INTO coin_ledger (user_id, delta, reason, created_at) VALUES (?, ?, ?, ?)'),
    stats: db.prepare('UPDATE users SET games_played = games_played + 1, wins = wins + ? WHERE id = ?')
  };

  function botName(t) {
    const taken = new Set(t.seats.filter((x) => x && x.isBot).map((x) => x.name));
    const free = BOT_NAMES.map((n) => `${n} (bot)`).filter((n) => !taken.has(n));
    return free[crypto.randomInt(free.length)];
  }

  function emitToUser(userId, event, payload) { io.to(`user:${userId}`).emit(event, payload); }

  function changeCoins(userId, delta, reason) {
    const info = q.addCoins.run(delta, userId, delta);
    if (info.changes !== 1) return false;
    q.ledger.run(userId, delta, reason, Date.now());
    emitToUser(userId, 'me:coins', { coins: q.coins.get(userId).coins });
    return true;
  }

  function walletFor(table) {
    const seatObj = (seat) => table.seats[seat];
    return {
      canAfford(seat, amt) {
        const s = seatObj(seat);
        return s.isBot ? s.coins >= amt : q.coins.get(s.userId).coins >= amt;
      },
      debit(seat, amt, reason) {
        const s = seatObj(seat);
        if (s.isBot) { s.coins -= amt; return true; }
        return changeCoins(s.userId, -amt, reason);
      },
      credit(seat, amt, reason) {
        const s = seatObj(seat);
        if (s.isBot) { s.coins += amt; return; }
        changeCoins(s.userId, amt, reason);
      }
    };
  }

  function summary(t) {
    const host = t.seats.find((s) => s && s.userId === t.hostId);
    return {
      id: t.id,
      game: t.game,
      gameName: ENGINES[t.game].name,
      host: host ? host.name : '',
      seated: t.seats.filter(Boolean).length,
      maxSeats: t.maxSeats,
      status: t.status,
      boot: t.boot
    };
  }

  function seatOf(t, userId) { return t.seats.findIndex((s) => s && s.userId === userId); }

  function viewFor(t, userId) {
    const mySeat = seatOf(t, userId);
    const cur = t.engine && t.status === 'playing' ? t.engine.currentSeat() : null;
    return {
      table: {
        id: t.id,
        game: t.game,
        gameName: ENGINES[t.game].name,
        status: t.status,
        hostId: t.hostId,
        isHost: t.hostId === userId,
        mySeat,
        maxSeats: t.maxSeats,
        minPlayers: ENGINES[t.game].minPlayers,
        boot: t.boot,
        usesCoins: ENGINES[t.game].usesCoins,
        turnDeadline: cur !== null && t.seats[cur] && !t.seats[cur].isBot && !t.seats[cur].away ? t.turnDeadline : null,
        seats: t.seats.map((s, i) => s && { index: i, name: s.name, isBot: s.isBot, away: !!s.away, color: s.color, userId: s.userId || null, coins: s.isBot ? s.coins : null })
      },
      game: t.engine ? t.engine.viewFor(mySeat) : null,
      chat: t.chat.slice(-30)
    };
  }

  function broadcast(t) {
    for (const uid of t.audience) emitToUser(uid, 'table:state', viewFor(t, uid));
  }

  function broadcastLobby() { io.emit('lobby:changed'); }

  function clearTimer(t) { if (t.timer) { clearTimeout(t.timer); t.timer = null; } }

  function schedule(t) {
    clearTimer(t);
    if (t.status !== 'playing') return;
    const seat = t.engine.currentSeat();
    if (seat === null || seat === undefined) return;
    const s = t.seats[seat];
    if (!s || s.isBot || s.away) {
      t.turnDeadline = null;
      t.timer = setTimeout(() => autoMove(t, seat, 'bot'), 700 + crypto.randomInt(900));
    } else {
      t.turnDeadline = Date.now() + TURN_SECONDS * 1000;
      t.timer = setTimeout(() => autoMove(t, seat, 'timeout'), TURN_SECONDS * 1000);
    }
  }

  function autoMove(t, seat, why) {
    t.timer = null;
    if (t.status !== 'playing' || t.engine.currentSeat() !== seat) return;
    for (let k = 0; k < 4 && t.status === 'playing' && t.engine.currentSeat() === seat; k++) {
      let action = why === 'bot' ? t.engine.botAction(seat) : t.engine.timeoutAction(seat);
      if (!action) break;
      let res = t.engine.act(seat, action);
      if (res.error) {
        action = t.engine.timeoutAction(seat);
        res = action ? t.engine.act(seat, action) : res;
      }
      if (why === 'bot') break; // bots take one action per tick so people can follow along
    }
    afterChange(t);
  }

  function afterChange(t) {
    if (t.engine && t.engine.isOver() && t.status === 'playing') {
      t.status = 'ended';
      clearTimer(t);
      const res = t.engine.results() || { winners: [] };
      for (const [i, s] of t.seats.entries()) {
        if (s && !s.isBot && t.roundSeats.includes(i)) q.stats.run(res.winners.includes(i) ? 1 : 0, s.userId);
      }
      // Seats of people who left mid-round are freed now.
      t.seats = t.seats.map((s) => (s && s.away ? null : s));
      t.dealerIndex += 1;
      broadcastLobby();
    } else {
      schedule(t);
    }
    broadcast(t);
  }

  function create(user, opts = {}) {
    const def = ENGINES[opts.game];
    if (!def) return { error: 'That game is not available yet.' };
    const bots = Math.max(0, Math.min(def.maxPlayers - 1, Number(opts.bots) || 0));
    const boot = BOOTS.includes(Number(opts.boot)) ? Number(opts.boot) : 100;
    const t = {
      id: crypto.randomBytes(5).toString('hex'),
      game: opts.game,
      hostId: user.id,
      maxSeats: def.maxPlayers,
      boot,
      seats: new Array(def.maxPlayers).fill(null),
      engine: null,
      status: 'waiting',
      chat: [],
      audience: new Set([user.id]),
      timer: null,
      turnDeadline: null,
      dealerIndex: 0,
      roundSeats: []
    };
    t.seats[0] = { userId: user.id, name: user.display_name, color: user.avatar_color, isBot: false };
    for (let i = 0; i < bots; i++) {
      t.seats[i + 1] = { isBot: true, name: botName(t), color: BOT_COLORS[i % BOT_COLORS.length], coins: 20000 };
    }
    tables.set(t.id, t);
    broadcastLobby();
    return { table: t };
  }

  function get(id) { return tables.get(String(id)); }

  function watch(user, id) {
    const t = get(id);
    if (!t) return { error: 'Table not found.' };
    t.audience.add(user.id);
    emitToUser(user.id, 'table:state', viewFor(t, user.id));
    return { ok: true };
  }

  function sit(user, id) {
    const t = get(id);
    if (!t) return { error: 'Table not found.' };
    t.audience.add(user.id);
    if (seatOf(t, user.id) >= 0) { broadcast(t); return { ok: true }; }
    if (t.status === 'playing') return { error: 'A round is in progress. You can sit when it ends.' };
    const free = t.seats.findIndex((s) => !s);
    if (free < 0) return { error: 'The table is full.' };
    t.seats[free] = { userId: user.id, name: user.display_name, color: user.avatar_color, isBot: false };
    broadcast(t);
    broadcastLobby();
    return { ok: true };
  }

  function addBot(user, id) {
    const t = get(id);
    if (!t) return { error: 'Table not found.' };
    if (t.hostId !== user.id) return { error: 'Only the host can add bots.' };
    if (t.status === 'playing') return { error: 'Wait for the round to end.' };
    const free = t.seats.findIndex((s) => !s);
    if (free < 0) return { error: 'The table is full.' };
    t.seats[free] = { isBot: true, name: botName(t), color: BOT_COLORS[free % BOT_COLORS.length], coins: 20000 };
    broadcast(t);
    broadcastLobby();
    return { ok: true };
  }

  function leave(user, id) {
    const t = get(id);
    if (!t) return { ok: true };
    t.audience.delete(user.id);
    const i = seatOf(t, user.id);
    if (i >= 0) {
      if (t.status === 'playing' && t.roundSeats.includes(i)) t.seats[i].away = true; // a bot plays their hand out
      else t.seats[i] = null;
    }
    const humans = t.seats.filter((s) => s && !s.isBot && !s.away);
    if (!humans.length) {
      clearTimer(t);
      tables.delete(t.id);
      broadcastLobby();
      return { ok: true };
    }
    if (t.hostId === user.id) t.hostId = humans[0].userId;
    if (t.status === 'playing') schedule(t);
    broadcast(t);
    broadcastLobby();
    return { ok: true };
  }

  function start(user, id) {
    const t = get(id);
    if (!t) return { error: 'Table not found.' };
    if (t.hostId !== user.id) return { error: 'Only the host can start.' };
    if (t.status === 'playing') return { error: 'Already playing.' };
    const def = ENGINES[t.game];
    const seated = t.seats.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
    if (seated.length < def.minPlayers) return { error: `Need at least ${def.minPlayers} players. Add a bot or invite a friend.` };
    const wallet = walletFor(t);
    if (def.usesCoins) {
      for (const i of seated) {
        if (!wallet.canAfford(i, t.boot * 2)) return { error: `${t.seats[i].name} does not have enough coins for this table.` };
      }
    }
    t.roundSeats = seated;
    t.engine = new def.Engine({
      players: seated.map((i) => ({ seat: i, name: t.seats[i].name })),
      options: { boot: t.boot, dealerIndex: t.dealerIndex },
      wallet
    });
    t.engine.start();
    t.status = 'playing';
    broadcastLobby();
    afterChange(t);
    return { ok: true };
  }

  function act(user, id, action) {
    const t = get(id);
    if (!t || t.status !== 'playing') return { error: 'No round in progress.' };
    const i = seatOf(t, user.id);
    if (i < 0) return { error: 'You are not seated at this table.' };
    if (!action || typeof action.type !== 'string') return { error: 'Bad action.' };
    const res = t.engine.act(i, action);
    if (res.error) return res;
    afterChange(t);
    return { ok: true };
  }

  function chat(user, id, body) {
    const t = get(id);
    if (!t) return { error: 'Table not found.' };
    const text = String(body || '').trim().slice(0, 300);
    if (!text) return { error: 'Empty message.' };
    const msg = { name: user.display_name, color: user.avatar_color, body: text, at: Date.now() };
    t.chat.push(msg);
    if (t.chat.length > 100) t.chat.shift();
    for (const uid of t.audience) emitToUser(uid, 'table:chat', { tableId: t.id, msg });
    return { ok: true };
  }

  function list(game) {
    return [...tables.values()].filter((t) => !game || t.game === game).map(summary);
  }

  function disconnectUser(userId) {
    for (const t of tables.values()) if (t.audience.has(userId) || seatOf(t, userId) >= 0) leave({ id: userId }, t.id);
  }

  return { create, watch, sit, addBot, leave, start, act, chat, list, get, disconnectUser, BOOTS };
}

module.exports = { createTableManager, TURN_SECONDS };
