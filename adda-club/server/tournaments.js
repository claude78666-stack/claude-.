// Tournaments are paid: every one has a token entry fee, and only skill games (2048, Math Sprint)
// have tournaments. Every other game is solo play with free chips. The free kinds below (sitgo,
// hosted, freeroll, chip skill) are retired and only run when config.freeTournaments is on.
//
//  skill    – 2048 / Math Sprint. Paid entry (chips, or token where legal). Server replays every run.
//  sitgo    – any house game. 5 or 10 players pay a CHIP entry, each gets the same tournament stack
//             and the same number of rounds; biggest stack at the end wins the chip pool.
//             Players can also make their own (host_id set): a name, a game and one chip entry that
//             everyone pays. No platform fee on these; the host can start early once 2+ have joined.
//  hosted   – a player-made cup: any house game, FREE to enter. The host pays the prize in the
//             token (on-chain, verified before it goes live); winners are paid from the treasury.
//  freeroll – any house game, FREE to enter. Prize pool is paid by the platform treasury in the
//             token, straight to winners' wallets. No entry fee and no purchase needed: that is what
//             keeps chance games out of gambling (no stake = no bet).
//
// Rule enforced here: chance games never take a token entry fee.
const crypto = require('crypto');
const { db, tx, adjust } = require('./db');
const Skill = require('../shared/skill');
const config = require('./config');
const G = () => require('./games');
const payouts = () => require('./payouts');
const price = require('./price');

const SKILL_GAMES = {
  g2048: { name: '2048 Speed Run', limitMs: 180000, desc: '3 minutes. Merge tiles, highest score wins. Everyone gets the same tiles.' },
  math: { name: 'Math Sprint', limitMs: 60000, desc: '60 seconds of mental math. Streaks score extra.' },
};
const err = (m, s = 400) => Object.assign(new Error(m), { status: s });
const gameName = (id) => SKILL_GAMES[id]?.name || G().CATALOG.find((g) => g.id === id)?.name || id;

const CHIP_TEMPLATES = [
  { game: 'g2048', currency: 'chips', fee: 500, max: 5 }, { game: 'math', currency: 'chips', fee: 500, max: 5 },
  { game: 'g2048', currency: 'chips', fee: 2000, max: 10 }, { game: 'math', currency: 'chips', fee: 1000, max: 10 },
];
// Paid lobbies are priced in dollars. The token entry is worked out from the live price and locks
// when the first player joins, so everyone in a lobby pays the same number of tokens.
const TOKEN_TEMPLATES = [
  { game: 'math', usd: 1, max: 2 }, { game: 'math', usd: 5, max: 5 }, { game: 'math', usd: 10, max: 10 }, { game: 'math', usd: 50, max: 10 },
  { game: 'g2048', usd: 1, max: 2 }, { game: 'g2048', usd: 5, max: 5 }, { game: 'g2048', usd: 10, max: 10 }, { game: 'g2048', usd: 50, max: 20 },
];
const free = () => config.freeTournaments;
const isPaid = (t) => t.kind === 'skill' && t.currency === 'token';
const gone = () => err(`Free tournaments have ended. Every tournament now has a $${config.tokenSymbol} entry.`, 410);
const CHANCE_RULES = { start_stack: 10000, min_bet: 100, max_bet: 1000 };
const SITGO = { rounds: 30, windowMs: 20 * 60 * 1000, fee: 1000, popular: ['crash', 'blackjack', 'craps', 'colors'] };
const SKILL_WINDOW_MS = 15 * 60 * 1000;
const OPEN_TTL = 24 * 3600 * 1000;

function prizeSplit(n) {
  if (n <= 2) return [1];
  if (n <= 5) return [0.65, 0.35];
  if (n <= 10) return [0.5, 0.3, 0.2];
  return [0.4, 0.25, 0.15, 0.1, 0.1];
}
const FREEROLL_SPLIT = [0.3, 0.2, 0.12, 0.08, 0.06, 0.05, 0.05, 0.05, 0.05, 0.04];
// Free-to-enter cups with a token prize: the platform's own (freeroll) and player-hosted ones.
const isCup = (t) => t.kind === 'freeroll' || t.kind === 'hosted';
const splitFor = (t) => (t.kind === 'freeroll' || (t.kind === 'hosted' && t.max_players > 10) ? FREEROLL_SPLIT : prizeSplit(t.max_players));

for (const sql of [
  'ALTER TABLE tournaments ADD COLUMN host_id INTEGER', 'ALTER TABLE tournaments ADD COLUMN title TEXT',
  'ALTER TABLE tournaments ADD COLUMN invite_code TEXT', 'ALTER TABLE tournaments ADD COLUMN funding_ref TEXT',
  'ALTER TABLE tournaments ADD COLUMN deposit REAL NOT NULL DEFAULT 0', 'ALTER TABLE tournaments ADD COLUMN host_fee REAL NOT NULL DEFAULT 0',
  'ALTER TABLE tournaments ADD COLUMN funded_sig TEXT', 'ALTER TABLE tournaments ADD COLUMN entry_usd REAL NOT NULL DEFAULT 0',
]) { try { db.exec(sql); } catch { /* already there */ } }
// One on-chain payment can fund one cup, never two.
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_tournaments_funded_sig ON tournaments(funded_sig) WHERE funded_sig IS NOT NULL');

function insertT(f) {
  return Number(db.prepare(`INSERT INTO tournaments (kind, game, currency, entry_fee, max_players, seed, status, play_window_ms, fee_pct, created_at,
      starts_at, ends_at, prize_amount, prize_currency, start_stack, rounds, min_bet, max_bet, host_id, title, invite_code, funding_ref, deposit, host_fee)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(f.kind, f.game, f.currency, f.fee, f.max, crypto.randomBytes(16).toString('hex'), f.status || 'open', f.window, f.feePct ?? config.platformFeePct, Date.now(),
      f.startsAt ?? null, f.endsAt ?? null, f.prize || 0, f.prizeCurrency || f.currency, f.stack || 0, f.rounds || 0, f.minBet || 0, f.maxBet || 0,
      f.hostId ?? null, f.title ?? null, f.inviteCode ?? null, f.fundingRef ?? null, f.deposit || 0, f.hostFee || 0).lastInsertRowid);
}

function ensureOpen() {
  const has = (kind, game, currency, fee, max) => db.prepare("SELECT 1 FROM tournaments WHERE status='open' AND host_id IS NULL AND kind=? AND game=? AND currency=? AND entry_fee=? AND max_players=?").get(kind, game, currency, fee, max);
  for (const t of TOKEN_TEMPLATES) {
    if (db.prepare("SELECT 1 FROM tournaments WHERE status='open' AND kind='skill' AND currency='token' AND game=? AND entry_usd=? AND max_players=?").get(t.game, t.usd, t.max)) continue;
    const id = insertT({ kind: 'skill', game: t.game, currency: 'token', fee: price.tokensFor(t.usd) || 0, max: t.max, window: SKILL_WINDOW_MS });
    db.prepare('UPDATE tournaments SET entry_usd=? WHERE id=?').run(t.usd, id);
  }
  requote();
  for (const t of free() ? CHIP_TEMPLATES : []) if (!has('skill', t.game, t.currency, t.fee, t.max)) insertT({ kind: 'skill', ...t, window: SKILL_WINDOW_MS });
  if (!free()) return;
  for (const g of G().CATALOG) {
    for (const max of SITGO.popular.includes(g.id) ? [5, 10] : [5]) {
      if (!has('sitgo', g.id, 'chips', SITGO.fee, max)) insertT({ kind: 'sitgo', game: g.id, currency: 'chips', fee: SITGO.fee, max, window: SITGO.windowMs,
        stack: CHANCE_RULES.start_stack, rounds: SITGO.rounds, minBet: CHANCE_RULES.min_bet, maxBet: CHANCE_RULES.max_bet });
    }
  }
  // Free token cups: always N running, rotating through every game.
  const liveFree = db.prepare("SELECT COUNT(*) AS n FROM tournaments WHERE kind='freeroll' AND status='live'").get().n;
  for (let i = liveFree; i < config.freeroll.concurrent; i++) {
    const made = db.prepare("SELECT COUNT(*) AS n FROM tournaments WHERE kind='freeroll'").get().n;
    const games = config.freeroll.games.length ? config.freeroll.games : G().CATALOG.map((g) => g.id);
    const running = new Set(db.prepare("SELECT game FROM tournaments WHERE kind='freeroll' AND status='live'").all().map((r) => r.game));
    let game = games[made % games.length];
    for (let k = 0; running.has(game) && k < games.length; k++) game = games[(made + k) % games.length];
    const now = Date.now();
    insertT({ kind: 'freeroll', game, currency: 'chips', fee: 0, max: config.freeroll.maxPlayers, window: config.freeroll.minutes * 60000, status: 'live', feePct: 0,
      startsAt: now, endsAt: now + config.freeroll.minutes * 60000, prize: config.freeroll.prize, prizeCurrency: 'token',
      stack: CHANCE_RULES.start_stack, rounds: config.freeroll.rounds, minBet: CHANCE_RULES.min_bet, maxBet: CHANCE_RULES.max_bet });
  }
}

// Empty dollar-priced lobbies follow the live price; one with a player in it keeps its locked amount.
function requote() {
  for (const t of db.prepare("SELECT id, entry_usd, entry_fee FROM tournaments t WHERE status='open' AND entry_usd > 0 AND NOT EXISTS (SELECT 1 FROM entries e WHERE e.tournament_id = t.id)").all()) {
    const fee = price.tokensFor(t.entry_usd);
    if (fee && fee !== t.entry_fee) db.prepare('UPDATE tournaments SET entry_fee=? WHERE id=?').run(fee, t.id);
  }
}

function ranked(t) {
  const rows = db.prepare('SELECT e.*, u.username, u.avatar, u.wallet FROM entries e JOIN users u ON u.id = e.user_id WHERE tournament_id = ?').all(t.id);
  if (t.status === 'settled') return rows.sort((a, b) => (a.rank || 1e9) - (b.rank || 1e9));
  const score = (e) => (t.kind === 'skill' ? e.score || 0 : e.stack);
  return rows.sort((a, b) => (t.kind !== 'skill' ? (!!b.submitted_at - !!a.submitted_at) : 0) || score(b) - score(a) || (a.submitted_at || 9e15) - (b.submitted_at || 9e15));
}

function summary(t, userId, { full } = {}) {
  const entries = ranked(t);
  const n = entries.length;
  const pool = isCup(t) ? t.prize_amount : t.entry_fee * n;
  const prizePool = isCup(t) ? t.prize_amount : pool * (1 - t.fee_pct / 100);
  const fullPool = isCup(t) ? t.prize_amount : t.entry_fee * t.max_players * (1 - t.fee_pct / 100);
  const me = entries.find((e) => e.user_id === userId);
  const show = (e, i) => ({
    userId: e.user_id, username: e.username || e.wallet.slice(0, 4) + '…' + e.wallet.slice(-4), avatar: e.avatar, place: e.rank || i + 1,
    played: !!e.submitted_at, rank: e.rank, prize: e.prize,
    score: t.kind === 'skill' ? (t.status === 'settled' || e.user_id === userId ? e.score : e.submitted_at ? '✓' : null) : e.stack,
    roundsLeft: t.kind === 'skill' ? undefined : e.rounds_left,
  });
  return {
    id: t.id, kind: t.kind, game: t.game, gameName: gameName(t.game), desc: SKILL_GAMES[t.game]?.desc || '',
    limitMs: SKILL_GAMES[t.game]?.limitMs, currency: t.currency, entryFee: t.entry_fee, entryUsd: t.entry_usd || null, locked: t.status !== 'open' || n > 0, maxPlayers: t.max_players, status: t.status,
    startsAt: t.starts_at, endsAt: t.ends_at, feePct: t.fee_pct, playerCount: n,
    pool, prizePool, fullPool, prizeCurrency: isCup(t) ? 'token' : t.currency, split: splitFor(t),
    ...(t.host_id ? hostedInfo(t, userId) : {}),
    rules: t.kind === 'skill' ? null : { startStack: t.start_stack, rounds: t.rounds, minBet: t.min_bet, maxBet: t.max_bet },
    players: (full ? entries : entries.slice(0, 20)).map(show),
    joined: !!me, myPlace: me ? entries.indexOf(me) + 1 : null,
    myEntry: me ? { started: !!me.started_at, submitted: !!me.submitted_at, score: me.score, stack: me.stack, roundsLeft: me.rounds_left, prize: me.prize } : null,
  };
}

function hostedInfo(t, userId) {
  const host = db.prepare('SELECT id, username, avatar, wallet FROM users WHERE id=?').get(t.host_id) || {};
  const mine = t.host_id === userId;
  return {
    title: t.title, inviteOnly: !!t.invite_code, host: { id: host.id, username: host.username || (host.wallet || '').slice(0, 4) + '…', avatar: host.avatar },
    hostFee: t.host_fee, hostFeePct: t.fee_pct, mine,
    ...(mine ? { inviteCode: t.invite_code, deposit: t.deposit, fundedSig: t.funded_sig } : {}),
  };
}
// A hosted cup is listed for everyone only once it is paid for and live, and only if it isn't invite-only.
const visibleTo = (t, userId) => (t.kind !== 'hosted' && !t.invite_code) || t.host_id === userId
  || (t.status !== 'funding' && !t.invite_code) || !!db.prepare('SELECT 1 FROM entries WHERE tournament_id=? AND user_id=?').get(t.id, userId);
function list(userId) {
  ensureOpen();
  const rows = db.prepare(`SELECT * FROM tournaments WHERE status IN ('open','live') OR (status='settled' AND settled_at > ?)
    OR (kind='hosted' AND host_id=? AND status='funding')
    ORDER BY kind='freeroll' DESC, status='live' DESC, status='open' DESC, id DESC LIMIT 200`).all(Date.now() - 6 * 3600 * 1000, userId);
  return rows.filter((t) => (free() || isPaid(t)) && visibleTo(t, userId)).map((t) => summary(t, userId));
}
function get(id, userId) {
  const t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
  if (!t) throw err('Tournament not found', 404);
  return summary(t, userId, { full: true });
}

try { db.exec('ALTER TABLE entries ADD COLUMN ip TEXT'); } catch { /* already there */ }
function join(user, id, { country, ip, code } = {}) {
  return tx(() => {
    const t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
    if (!t) throw err('Tournament not found', 404);
    if (db.prepare('SELECT 1 FROM entries WHERE tournament_id=? AND user_id=?').get(id, user.id)) throw err('You already joined');
    const n = db.prepare('SELECT COUNT(*) AS n FROM entries WHERE tournament_id=?').get(id).n;
    if (n >= t.max_players) throw err('Tournament is full');
    if (!free() && !isPaid(t)) throw gone();

    if (isCup(t)) {
      if (t.kind === 'hosted') {
        if (t.status === 'funding') throw err('This cup starts once the host has paid the prize');
        if (t.host_id === user.id) throw err("You can't play in a cup you host");
        if (t.invite_code && String(code || '') !== t.invite_code) throw err('This cup is invite-only: open it from the invite link', 403);
      }
      if (t.status !== 'live' || Date.now() > t.ends_at - 2 * 60000) throw err('This free cup is closing, join the next one');
      if (t.entry_fee !== 0) throw err('Free cups cannot have an entry fee');
      // Only people who can actually win may take a seat, so throwaway accounts can't fill the cup.
      const why = config.demoLogin ? null : eligibleForToken(user.id);
      if (why) throw err(`To join free cups you need to ${why.startsWith('hold') ? why : `use a real wallet account at least ${config.freeroll.minAccountAgeH}h old`}`, 403);
      if (ip && !config.demoLogin && db.prepare('SELECT COUNT(*) AS n FROM entries WHERE tournament_id=? AND ip=?').get(id, ip).n >= config.freeroll.maxPerIp)
        throw err('Too many accounts from your network in this cup', 429);
    } else {
      if (t.status !== 'open') throw err('This tournament is not open');
      if (t.kind === 'sitgo' && t.currency !== 'chips') throw err('Chance-game tournaments only take free chips');
      if (t.invite_code && t.host_id !== user.id && String(code || '') !== t.invite_code) throw err('This tournament is invite-only: open it from the invite link', 403);
      if (t.currency === 'token') {
        if (t.kind !== 'skill') throw err('Only skill games can have token entry fees');
        // A local demo plays with test tokens, so the launch and region checks don't apply there.
        if (!config.testMoney) {
          if (!config.paidMode) throw err('Token tournaments are not live yet');
          if (!country || config.paidBlockedCountries.includes(country)) throw err('Token tournaments are not available in your region', 451);
        }
      }
      if (t.entry_usd > 0) {
        if (n === 0) { // first player in: lock the token amount at the price right now
          const fee = price.tokensFor(t.entry_usd);
          if (!fee) throw err('The token price is not available right now. Try again in a minute.', 503);
          t.entry_fee = fee; db.prepare('UPDATE tournaments SET entry_fee=? WHERE id=?').run(fee, id);
        }
        if (!(t.entry_fee > 0)) throw err('The token price is not available right now. Try again in a minute.', 503);
      }
      if (t.entry_fee > 0) adjust(user.id, t.currency, -t.entry_fee, 'tournament_entry', id);
    }
    db.prepare('INSERT INTO entries (tournament_id, user_id, stack, rounds_left, ip) VALUES (?,?,?,?,?)').run(id, user.id, t.start_stack, t.rounds, ip || null);
    if (!isCup(t) && n + 1 === t.max_players) {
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
    if (t.host_id === user.id && t.kind === 'sitgo') throw err('You host this one: cancel it instead');
    const r = db.prepare('DELETE FROM entries WHERE tournament_id=? AND user_id=?').run(id, user.id);
    if (!r.changes) throw err('You are not in this tournament');
    if (t.entry_fee > 0) adjust(user.id, t.currency, t.entry_fee, 'tournament_refund', id);
    return summary(t, user.id);
  });
}

// ----- chance-game tournaments: called by the game engines inside their transaction -----
function useRound(user, id, game, bet) {
  const t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
  if (!t || t.kind === 'skill') throw err('Not a game tournament');
  if (t.status !== 'live' || Date.now() > t.ends_at) throw err('This tournament is not running');
  if (t.game !== game) throw err(`This tournament is for ${gameName(t.game)}`);
  const e = db.prepare('SELECT * FROM entries WHERE tournament_id=? AND user_id=?').get(id, user.id);
  if (!e) throw err('Join the tournament first');
  if (e.submitted_at || e.rounds_left <= 0) throw err('You have used all your rounds');
  if (bet < t.min_bet || bet > t.max_bet) throw err(`Tournament bets are ${t.min_bet}–${t.max_bet}`);
  db.prepare('UPDATE entries SET rounds_left = rounds_left - 1, started_at = COALESCE(started_at, ?) WHERE tournament_id=? AND user_id=?').run(Date.now(), id, user.id);
  return 't:' + id;
}

// After a tournament round is fully resolved: finish the entry when rounds are used up or the stack is too small.
function afterPlay(userId, id) {
  const t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
  const e = db.prepare('SELECT * FROM entries WHERE tournament_id=? AND user_id=?').get(id, userId);
  if (!t || !e) return null;
  if (!e.submitted_at && !G().hasLive(userId, id) && (e.rounds_left <= 0 || e.stack < t.min_bet)) {
    db.prepare('UPDATE entries SET submitted_at=?, score=?, rounds_left=0 WHERE tournament_id=? AND user_id=?').run(Date.now(), e.stack, id, userId);
    setImmediate(settleDue);
  }
  const now = db.prepare('SELECT * FROM entries WHERE tournament_id=? AND user_id=?').get(id, userId);
  return { id, stack: now.stack, roundsLeft: now.rounds_left, finished: !!now.submitted_at };
}

// ----- skill games -----
function start(user, id) {
  return tx(() => {
    const t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
    if (!t || t.kind !== 'skill' || t.status !== 'live') throw err('Tournament is not live');
    const e = db.prepare('SELECT * FROM entries WHERE tournament_id=? AND user_id=?').get(id, user.id);
    if (!e) throw err('You did not join this tournament');
    if (e.submitted_at) throw err('You already played');
    const now = Date.now();
    if (!e.started_at) db.prepare('UPDATE entries SET started_at=? WHERE tournament_id=? AND user_id=?').run(now, id, user.id);
    const startedAt = e.started_at || now;
    const limitMs = SKILL_GAMES[t.game].limitMs;
    const seed = `${t.seed}:${user.id}`; // each player gets their own board, so a second account can't preview it
    const out = { game: t.game, startedAt, limitMs, now, deadline: Math.min(startedAt + limitMs, t.ends_at) };
    if (t.game === 'g2048') out.seed = seed;
    else out.questions = Skill.mathQuestions(seed).map((q) => q.q); // answers stay on the server
    return out;
  });
}
function submit(user, id, payload = {}) {
  const res = tx(() => {
    const t = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
    if (!t || t.kind !== 'skill' || t.status !== 'live') throw err('Tournament is not live');
    const e = db.prepare('SELECT * FROM entries WHERE tournament_id=? AND user_id=?').get(id, user.id);
    if (!e || !e.started_at) throw err('Start the game first');
    if (e.submitted_at) throw err('Already submitted');
    const now = Date.now();
    const late = now > Math.min(e.started_at + SKILL_GAMES[t.game].limitMs, t.ends_at) + 5000;
    let score = 0;
    if (!late) {
      const seed = `${t.seed}:${user.id}`;
      score = t.game === 'g2048' ? Skill.g2048Replay(seed, String(payload.moves || '')).score : Skill.mathScore(seed, payload.answers);
    }
    db.prepare('UPDATE entries SET submitted_at=?, score=? WHERE tournament_id=? AND user_id=?').run(now, score, id, user.id);
    return { score, late };
  });
  settleDue();
  return res;
}

// ----- settlement -----
function eligibleForToken(userId) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(userId);
  if (!u || u.banned) return 'banned';
  if (/^(DEMO|MAIL)/.test(u.wallet)) return 'demo account';
  if (Date.now() - u.created_at < config.freeroll.minAccountAgeH * 3600e3) return `account younger than ${config.freeroll.minAccountAgeH}h`;
  if (holderRequired() && !u.is_holder) return `hold at least ${config.holderMin} $${config.tokenSymbol}`;
  return null;
}
const holderRequired = () => config.freeroll.requireHolder && !!config.tokenMint && !!config.solanaRpc;
const winsToday = (userId) => db.prepare("SELECT COUNT(*) AS n FROM payouts WHERE user_id=? AND reason='freeroll_prize' AND created_at>?").get(userId, Date.now() - 864e5).n;

function settle(t) {
  const results = [];
  tx(() => {
    const entries = ranked(t).map((e) => ({ ...e, score: t.kind === 'skill' ? e.score || 0 : e.stack }));
    const split = splitFor(t);
    let winners = [];
    if (isCup(t)) {
      // Only players who finished their rounds and pass the anti-bot checks can win tokens.
      const hosted = t.kind === 'hosted';
      // (In a local demo with no real wallets, demo players can place in hosted cups; their payouts are skipped.)
      const canWin = (e) => (hosted ? config.demoLogin || !eligibleForToken(e.user_id) : !eligibleForToken(e.user_id) && winsToday(e.user_id) < config.freeroll.maxWinsPerDay);
      winners = entries.filter((e) => e.submitted_at && canWin(e)).slice(0, split.length);
      winners.forEach((e, i) => {
        e.prize = Math.floor(t.prize_amount * split[i] * 1e6) / 1e6;
        if (e.prize > 0) payouts().queue(e.user_id, e.prize, hosted ? 'cup_prize' : 'freeroll_prize', t.id);
      });
      // A hosted cup's prize is the host's money: whatever no eligible player won goes back to the host.
      if (hosted) {
        const left = Math.floor((t.prize_amount - winners.reduce((a, e) => a + e.prize, 0)) * 1e6) / 1e6;
        if (left > 0) payouts().queue(t.host_id, left, 'cup_refund', t.id);
      }
      // Anyone who finished but can't receive tokens is still ranked, just without a prize.
    } else {
      const scorers = entries.filter((e) => (t.kind === 'skill' ? e.score > 0 : true));
      const pool = t.entry_fee * entries.length;
      if (!scorers.length || pool === 0) {
        for (const e of entries) if (t.entry_fee > 0) adjust(e.user_id, t.currency, t.entry_fee, 'tournament_refund', t.id);
      } else {
        const fee = (pool * t.fee_pct) / 100, prizePool = pool - fee;
        winners = scorers.slice(0, split.length);
        const unclaimed = split.slice(winners.length).reduce((a, b) => a + b, 0);
        winners.forEach((e, i) => {
          const share = split[i] + (i === 0 ? unclaimed : 0);
          e.prize = t.currency === 'chips' ? Math.floor(prizePool * share) : Math.floor(prizePool * share * 1e6) / 1e6;
          if (e.prize > 0) adjust(e.user_id, t.currency, e.prize, 'tournament_prize', t.id);
        });
        db.prepare('INSERT INTO ledger (user_id, currency, amount, reason, ref, created_at) VALUES (NULL,?,?,?,?,?)').run(t.currency, fee, 'platform_fee', String(t.id), Date.now());
      }
    }
    entries.forEach((e, i) => {
      db.prepare('UPDATE entries SET rank=?, prize=?, score=? WHERE tournament_id=? AND user_id=?').run(i + 1, e.prize || 0, e.score, t.id, e.user_id);
      results.push({ userId: e.user_id, rank: i + 1, prize: e.prize || 0 });
    });
    db.prepare("UPDATE tournaments SET status='settled', settled_at=? WHERE id=?").run(Date.now(), t.id);
  });
  return results;
}

// ----- player-made chip tournaments -----
// Anyone can start one from the ＋ button: a name, a game, one chip entry that EVERY player pays (the host
// too), the same starting stack and the same number of rounds for all. Biggest stack at the end wins.
// Chips are free and have no cash value, so this stays a free game; there's no platform fee on these.
const MINE = { entries: [100, 500, 1000, 2500, 5000], seats: [2, 3, 5, 10, 20, 50], rounds: [10, 20, 30],
  windows: { '10m': 10, '30m': 30, '1h': 60 }, maxOpen: 3 };
function mineOptions() {
  return { games: G().CATALOG.map((g) => ({ id: g.id, name: g.name })), entries: MINE.entries, seats: MINE.seats, rounds: MINE.rounds,
    windows: Object.keys(MINE.windows), stack: CHANCE_RULES.start_stack, minBet: CHANCE_RULES.min_bet, maxBet: CHANCE_RULES.max_bet,
    splits: Object.fromEntries(MINE.seats.map((n) => [n, prizeSplit(n)])) };
}
function createMine(user, body = {}) {
  if (!free()) throw gone();
  const game = G().CATALOG.find((g) => g.id === body.game);
  if (!game) throw err('Pick a game');
  const title = String(body.title || '').replace(/\s+/g, ' ').trim();
  if (title.length < 3 || title.length > 40) throw err('Give your tournament a name of 3–40 characters');
  const fee = Number(body.entry);
  if (!MINE.entries.includes(fee)) throw err('Pick the entry everyone pays');
  const max = Number(body.maxPlayers);
  if (!MINE.seats.includes(max)) throw err('Pick how many players');
  const rounds = Number(body.rounds);
  if (!MINE.rounds.includes(rounds)) throw err('Pick how many rounds');
  const minutes = MINE.windows[body.window];
  if (!minutes) throw err('Pick how long it runs once it starts');
  return tx(() => {
    const open = db.prepare("SELECT COUNT(*) AS n FROM tournaments WHERE host_id=? AND kind='sitgo' AND status IN ('open','live')").get(user.id).n;
    if (open >= MINE.maxOpen) throw err(`You can run up to ${MINE.maxOpen} tournaments at a time`);
    const u = db.prepare('SELECT chips FROM users WHERE id=?').get(user.id);
    if (u.chips < fee) throw err(`You need ${fee} chips to enter your own tournament`);
    const id = insertT({ kind: 'sitgo', game: game.id, currency: 'chips', fee, max, window: minutes * 60000, feePct: 0,
      stack: CHANCE_RULES.start_stack, rounds, minBet: CHANCE_RULES.min_bet, maxBet: CHANCE_RULES.max_bet,
      hostId: user.id, title, inviteCode: body.inviteOnly ? crypto.randomBytes(6).toString('hex') : null });
    // The host is the first player and pays the same entry as everyone else.
    adjust(user.id, 'chips', -fee, 'tournament_entry', id);
    db.prepare('INSERT INTO entries (tournament_id, user_id, stack, rounds_left) VALUES (?,?,?,?)').run(id, user.id, CHANCE_RULES.start_stack, rounds);
    return get(id, user.id);
  });
}
// The host can start before every seat is taken, once at least 2 people are in. Prizes are split for the real head count.
function beginMine(user, id) {
  return tx(() => {
    const t = db.prepare('SELECT * FROM tournaments WHERE id=?').get(id);
    if (!t || t.kind !== 'sitgo' || t.host_id !== user.id) throw err('Only the host can start this tournament', 403);
    if (t.status !== 'open') throw err('It has already started');
    const n = db.prepare('SELECT COUNT(*) AS n FROM entries WHERE tournament_id=?').get(id).n;
    if (n < 2) throw err('Wait for at least one more player');
    const now = Date.now();
    db.prepare("UPDATE tournaments SET status='live', max_players=?, starts_at=?, ends_at=? WHERE id=?").run(n, now, now + t.play_window_ms, id);
    return get(id, user.id);
  });
}
// Before it starts the host can call it off: everyone gets their entry back.
function cancelMine(user, id) {
  return tx(() => {
    const t = db.prepare('SELECT * FROM tournaments WHERE id=?').get(id);
    if (!t || t.kind !== 'sitgo' || t.host_id !== user.id) throw err('Only the host can cancel this tournament', 403);
    if (t.status !== 'open') throw err('It has already started');
    for (const e of db.prepare('SELECT user_id FROM entries WHERE tournament_id=?').all(id)) adjust(e.user_id, 'chips', t.entry_fee, 'tournament_refund', id);
    db.prepare("UPDATE tournaments SET status='cancelled' WHERE id=?").run(id);
    return { ok: true };
  });
}
function byInviteMine(id, code, userId) {
  const t = db.prepare("SELECT * FROM tournaments WHERE id=? AND kind='sitgo' AND host_id IS NOT NULL").get(id);
  if (!t || !t.invite_code || t.invite_code !== String(code || '')) throw err('This invite link is not valid', 404);
  return get(id, userId);
}

let onSettled = () => {};
let settling = false;
function settleDue() {
  if (settling) return; settling = true;
  try {
    const now = Date.now();
    for (const t of db.prepare("SELECT * FROM tournaments WHERE status='live'").all()) {
      const left = db.prepare('SELECT COUNT(*) AS n FROM entries WHERE tournament_id=? AND submitted_at IS NULL').get(t.id).n;
      const allDone = !isCup(t) && left === 0;
      // One broken tournament must not stop the others (or crash the server): log it and move on.
      if (allDone || now > t.ends_at + 6000) { try { const r = settle(t); onSettled(t, r); } catch (e) { console.error('settle tournament', t.id, e); } }
    }
    for (const t of db.prepare("SELECT * FROM tournaments WHERE status='open' AND created_at < ?").all(now - OPEN_TTL)) {
      tx(() => {
        for (const e of db.prepare('SELECT * FROM entries WHERE tournament_id=?').all(t.id)) if (t.entry_fee > 0) adjust(e.user_id, t.currency, t.entry_fee, 'tournament_refund', t.id);
        db.prepare("UPDATE tournaments SET status='cancelled' WHERE id=?").run(t.id);
      });
    }
    // Hosted cups nobody paid for in time are dropped (a late payment is refunded in full, see hosted.js).
    db.prepare("UPDATE tournaments SET status='cancelled' WHERE kind='hosted' AND status='funding' AND created_at < ?").run(now - config.hosted.fundMinutes * 60000);
    ensureOpen();
  } catch (e) { console.error('settleDue', e); } finally { settling = false; }
}

// Free tournaments were retired: refund and close every lobby that hasn't started. Ones already
// running finish and settle as normal, so nobody loses an entry or a prize.
function retireFree() {
  // Token lobbies from before dollar pricing are closed too (refunded), whatever the switch says.
  tx(() => {
    for (const t of db.prepare(`SELECT * FROM tournaments WHERE status IN ('open','funding') AND (${free() ? '0' : "NOT (kind='skill' AND currency='token')"} OR (kind='skill' AND currency='token' AND entry_usd = 0))`).all()) {
      if (t.entry_fee > 0) for (const e of db.prepare('SELECT user_id FROM entries WHERE tournament_id=?').all(t.id)) adjust(e.user_id, t.currency, t.entry_fee, 'tournament_refund', t.id);
      db.prepare("UPDATE tournaments SET status='cancelled' WHERE id=?").run(t.id);
    }
  });
}

function init(cb) { onSettled = cb || onSettled; price.start(); retireFree(); ensureOpen(); setInterval(settleDue, 5000); }

module.exports = { retireFree, isPaid, mineOptions, createMine, beginMine, cancelMine, byInviteMine, MINE, insertT, isCup, CHANCE_RULES, SKILL_GAMES, GAMES: SKILL_GAMES, list, get, join, leave, start, submit, useRound, afterPlay, settleDue, settle, init, prizeSplit, eligibleForToken, FREEROLL_SPLIT };
