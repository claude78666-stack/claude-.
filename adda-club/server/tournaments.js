// Skill tournaments: 5, 10 or 20 players each pay an entry fee, everyone plays
// the same skill game once, and the best scores split the prize pool.
// The platform keeps a fixed fee (PLATFORM_FEE_PCT); it never plays against users.
//
// Only SKILL games are allowed here. Chance games (cards vs dealer, Rocket,
// slots…) must never get a paid entry fee: entry fee + prize + chance = gambling.
const crypto = require('crypto');
const { db, tx, adjust } = require('./db');
const Skill = require('../shared/skill');
const config = require('./config');

const GAMES = {
  g2048: { name: '2048 Speed Run', limitMs: 180000, desc: '3 minutes. Merge tiles, highest score wins. Everyone gets the same tiles.' },
  math: { name: 'Math Sprint', limitMs: 60000, desc: '60 seconds of mental maths. Streaks score extra.' },
};
const SKILL_ONLY = new Set(Object.keys(GAMES));

const TEMPLATES = [
  { game: 'g2048', currency: 'chips', fee: 500, max: 5 },
  { game: 'math', currency: 'chips', fee: 500, max: 5 },
  { game: 'g2048', currency: 'chips', fee: 2000, max: 10 },
  { game: 'math', currency: 'chips', fee: 1000, max: 10 },
  { game: 'g2048', currency: 'token', fee: 100, max: 5 },
  { game: 'math', currency: 'token', fee: 100, max: 10 },
  { game: 'g2048', currency: 'token', fee: 500, max: 20 },
];
const WINDOW_MS = 15 * 60 * 1000;   // time players have to play once the lobby is full
const OPEN_TTL = 24 * 3600 * 1000;  // unfilled lobbies are refunded after a day

const err = (m, s = 400) => Object.assign(new Error(m), { status: s });
const playerSeed = (t, userId) => (t.game === 'math' ? `${t.seed}:${userId}` : t.seed);

function prizeSplit(n) {
  if (n <= 5) return [0.65, 0.35];
  if (n <= 10) return [0.5, 0.3, 0.2];
  return [0.4, 0.25, 0.15, 0.1, 0.1];
}

function ensureOpen() {
  for (const t of TEMPLATES) {
    const open = db.prepare("SELECT id FROM tournaments WHERE status='open' AND game=? AND currency=? AND entry_fee=? AND max_players=?").get(t.game, t.currency, t.fee, t.max);
    if (!open) db.prepare('INSERT INTO tournaments (game, currency, entry_fee, max_players, seed, status, play_window_ms, fee_pct, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(t.game, t.currency, t.fee, t.max, crypto.randomBytes(16).toString('hex'), 'open', WINDOW_MS, config.platformFeePct, Date.now());
  }
}

function summary(t, userId) {
  const entries = db.prepare('SELECT e.*, u.username, u.avatar, u.wallet FROM entries e JOIN users u ON u.id = e.user_id WHERE tournament_id = ? ORDER BY COALESCE(e.rank, 999), e.score DESC').all(t.id);
  const pool = t.entry_fee * entries.length;
  const me = entries.find((e) => e.user_id === userId);
  return {
    id: t.id, game: t.game, gameName: GAMES[t.game].name, desc: GAMES[t.game].desc, limitMs: GAMES[t.game].limitMs,
    currency: t.currency, entryFee: t.entry_fee, maxPlayers: t.max_players, status: t.status,
    startsAt: t.starts_at, endsAt: t.ends_at, feePct: t.fee_pct,
    pool, prizePool: pool * (1 - t.fee_pct / 100), split: prizeSplit(t.max_players),
    players: entries.map((e) => ({ userId: e.user_id, username: e.username || e.wallet.slice(0, 4) + '…' + e.wallet.slice(-4), avatar: e.avatar,
      played: !!e.submitted_at, score: t.status === 'settled' || e.user_id === userId ? e.score : (e.submitted_at ? '✓' : null), rank: e.rank, prize: e.prize })),
    joined: !!me, myEntry: me ? { started: !!me.started_at, submitted: !!me.submitted_at, score: me.score } : null,
  };
}

function list(userId) {
  ensureOpen();
  const rows = db.prepare("SELECT * FROM tournaments WHERE status IN ('open','live') OR (status='settled' AND settled_at > ?) ORDER BY status='live' DESC, status='open' DESC, id DESC LIMIT 60").all(Date.now() - 6 * 3600 * 1000);
  return rows.map((t) => summary(t, userId));
}

function get(id, userId) {
  const t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
  if (!t) throw err('Tournament not found', 404);
  return summary(t, userId);
}

function join(user, id, { country } = {}) {
  return tx(() => {
    const t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
    if (!t || t.status !== 'open') throw err('This tournament is not open');
    if (!SKILL_ONLY.has(t.game)) throw err('Only skill games can have entry fees');
    if (t.currency === 'token') {
      if (!config.paidMode) throw err('Token tournaments are not live yet');
      if (!country || config.paidBlockedCountries.includes(country)) throw err('Token tournaments are not available in your region', 451);
    }
    if (db.prepare('SELECT 1 FROM entries WHERE tournament_id=? AND user_id=?').get(id, user.id)) throw err('You already joined');
    const n = db.prepare('SELECT COUNT(*) AS n FROM entries WHERE tournament_id=?').get(id).n;
    if (n >= t.max_players) throw err('Tournament is full');
    adjust(user.id, t.currency, -t.entry_fee, 'tournament_entry', id);
    db.prepare('INSERT INTO entries (tournament_id, user_id) VALUES (?,?)').run(id, user.id);
    if (n + 1 === t.max_players) {
      const now = Date.now();
      db.prepare("UPDATE tournaments SET status='live', starts_at=?, ends_at=? WHERE id=?").run(now, now + t.play_window_ms, id);
    }
    ensureOpen();
    return summary(db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id), user.id);
  });
}

function leave(user, id) {
  return tx(() => {
    const t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
    if (!t || t.status !== 'open') throw err('You can only leave before the tournament fills up');
    const r = db.prepare('DELETE FROM entries WHERE tournament_id=? AND user_id=?').run(id, user.id);
    if (!r.changes) throw err('You are not in this tournament');
    adjust(user.id, t.currency, t.entry_fee, 'tournament_refund', id);
    return summary(t, user.id);
  });
}

// Starts the player's one timed attempt. The seed is only handed out once the
// lobby is full, so nobody can practise the exact board in advance.
function start(user, id) {
  return tx(() => {
    const t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
    if (!t || t.status !== 'live') throw err('Tournament is not live');
    const e = db.prepare('SELECT * FROM entries WHERE tournament_id=? AND user_id=?').get(id, user.id);
    if (!e) throw err('You did not join this tournament');
    if (e.submitted_at) throw err('You already played');
    const now = Date.now();
    if (!e.started_at) db.prepare('UPDATE entries SET started_at=? WHERE tournament_id=? AND user_id=?').run(now, id, user.id);
    const startedAt = e.started_at || now;
    const limitMs = GAMES[t.game].limitMs;
    const out = { game: t.game, startedAt, limitMs, now, deadline: Math.min(startedAt + limitMs, t.ends_at) };
    if (t.game === 'g2048') out.seed = playerSeed(t, user.id);
    else out.questions = Skill.mathQuestions(playerSeed(t, user.id)).map((q) => q.q); // answers stay on the server
    return out;
  });
}

function submit(user, id, payload = {}) {
  const res = tx(() => {
    const t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
    if (!t || t.status !== 'live') throw err('Tournament is not live');
    const e = db.prepare('SELECT * FROM entries WHERE tournament_id=? AND user_id=?').get(id, user.id);
    if (!e || !e.started_at) throw err('Start the game first');
    if (e.submitted_at) throw err('Already submitted');
    const now = Date.now();
    const late = now > Math.min(e.started_at + GAMES[t.game].limitMs, t.ends_at) + 5000;
    let score = 0;
    if (!late) {
      const seed = playerSeed(t, user.id);
      if (t.game === 'g2048') score = Skill.g2048Replay(seed, String(payload.moves || '')).score;
      else score = Skill.mathScore(seed, payload.answers);
    }
    db.prepare('UPDATE entries SET submitted_at=?, score=? WHERE tournament_id=? AND user_id=?').run(now, score, id, user.id);
    return { score, late };
  });
  settleDue();
  return res;
}

function settle(t) {
  tx(() => {
    const entries = db.prepare('SELECT * FROM entries WHERE tournament_id=?').all(t.id)
      .map((e) => ({ ...e, score: e.score || 0 }))
      .sort((a, b) => b.score - a.score || (a.submitted_at || Infinity) - (b.submitted_at || Infinity));
    const pool = t.entry_fee * entries.length;
    const scorers = entries.filter((e) => e.score > 0);
    if (!scorers.length) {
      for (const e of entries) adjust(e.user_id, t.currency, t.entry_fee, 'tournament_refund', t.id);
    } else {
      const fee = (pool * t.fee_pct) / 100;
      const prizePool = pool - fee;
      const split = prizeSplit(t.max_players);
      const winners = scorers.slice(0, split.length);
      const unclaimed = split.slice(winners.length).reduce((a, b) => a + b, 0);
      winners.forEach((e, i) => {
        let share = split[i] + (i === 0 ? unclaimed : 0);
        const prize = t.currency === 'chips' ? Math.floor(prizePool * share) : Math.floor(prizePool * share * 1e6) / 1e6;
        e.prize = prize;
        if (prize > 0) adjust(e.user_id, t.currency, prize, 'tournament_prize', t.id);
      });
      db.prepare('INSERT INTO ledger (user_id, currency, amount, reason, ref, created_at) VALUES (NULL,?,?,?,?,?)').run(t.currency, fee, 'platform_fee', String(t.id), Date.now());
    }
    entries.forEach((e, i) => db.prepare('UPDATE entries SET rank=?, prize=?, score=? WHERE tournament_id=? AND user_id=?').run(i + 1, e.prize || 0, e.score, t.id, e.user_id));
    db.prepare("UPDATE tournaments SET status='settled', settled_at=? WHERE id=?").run(Date.now(), t.id);
  });
}

let onSettled = () => {};
function settleDue() {
  const now = Date.now();
  for (const t of db.prepare("SELECT * FROM tournaments WHERE status='live'").all()) {
    const left = db.prepare('SELECT COUNT(*) AS n FROM entries WHERE tournament_id=? AND submitted_at IS NULL').get(t.id).n;
    if (left === 0 || now > t.ends_at + 6000) { settle(t); onSettled(t.id); }
  }
  for (const t of db.prepare("SELECT * FROM tournaments WHERE status='open' AND created_at < ?").all(now - OPEN_TTL)) {
    tx(() => {
      for (const e of db.prepare('SELECT * FROM entries WHERE tournament_id=?').all(t.id)) adjust(e.user_id, t.currency, t.entry_fee, 'tournament_refund', t.id);
      db.prepare("UPDATE tournaments SET status='cancelled' WHERE id=?").run(t.id);
    });
  }
}

function init(cb) { onSettled = cb || onSettled; ensureOpen(); setInterval(settleDue, 5000); }

module.exports = { GAMES, TEMPLATES, list, get, join, leave, start, submit, settleDue, init, prizeSplit };
