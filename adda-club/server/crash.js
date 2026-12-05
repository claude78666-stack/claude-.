// Rocket: one shared round for everyone online, run by the server clock.
// Before each round the server publishes SHA-256(roundSeed); after the crash it
// reveals roundSeed so anyone can recompute the crash point.
const crypto = require('crypto');
const { db, tx, adjust } = require('./db');
const T = () => require('./tournaments');

const BET_MS = 7000, PAUSE_MS = 3500, GROWTH = 0.00006;
const multAt = (ms) => Math.floor(Math.exp(GROWTH * ms) * 100) / 100;
const msFor = (mult) => Math.log(mult) / GROWTH;

function crashPointFor(seed) {
  const h = crypto.createHmac('sha256', seed).update('rocket').digest();
  const f = h.readUIntBE(0, 6) / 2 ** 48;           // uniform [0,1)
  return Math.max(1, Math.floor(99 / (1 - f)) / 100); // P(reaching x) = 0.99 / x  → 99% RTP
}

function createCrash(io, { onBigWin } = {}) {
  let round = null, history = [], id = 0;

  function publicState() {
    if (!round) return null;
    return {
      id: round.id, phase: round.phase, hash: round.hash,
      bettingEndsAt: round.bettingEndsAt, startedAt: round.startedAt, now: Date.now(),
      crashPoint: round.phase === 'crashed' ? round.crash : undefined,
      seed: round.phase === 'crashed' ? round.seed : undefined,
      bets: [...round.bets.values()].map((b) => ({ username: b.username, avatar: b.avatar, bet: b.bet, cashedAt: b.cashedAt || null, auto: b.auto || null })),
      history,
    };
  }
  const broadcast = () => io.to('game:crash').emit('crash:state', publicState());

  function newRound() {
    const seed = crypto.randomBytes(32).toString('hex');
    round = { id: ++id, seed, hash: crypto.createHash('sha256').update(seed).digest('hex'), crash: crashPointFor(seed),
      phase: 'betting', bettingEndsAt: Date.now() + BET_MS, bets: new Map() };
    broadcast();
    setTimeout(startRun, BET_MS);
  }
  function startRun() {
    round.phase = 'running'; round.startedAt = Date.now();
    broadcast();
    const crashAt = round.startedAt + msFor(round.crash);
    const tick = setInterval(() => {
      const now = Date.now();
      const m = multAt(now - round.startedAt);
      for (const b of round.bets.values()) if (!b.cashedAt && b.auto && b.auto <= Math.min(m, round.crash) && b.auto < round.crash) { try { settle(b, b.auto); } catch (e) { console.error('crash auto cashout', e); } }
      if (now >= crashAt) { clearInterval(tick); end(); }
    }, 50);
  }
  function settle(b, mult) {
    b.cashedAt = mult;
    const payout = Math.floor(b.bet * mult + 1e-9);
    tx(() => {
      adjust(b.userId, b.currency, payout, 'win:crash', round.id);
      if (b.currency === 'chips') db.prepare('INSERT INTO plays (user_id, game, bet, payout, detail, server_seed_hash, client_seed, nonce, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(b.userId, 'crash', b.bet, payout, JSON.stringify({ round: round.id, cashedAt: mult }), round.hash, 'round:' + round.id, 0, Date.now());
    });
    if (b.tid) T().afterPlay(b.userId, b.tid);
    io.to('user:' + b.userId).emit('crash:cashed', { mult, payout, tournamentId: b.tid || null });
    if (payout - b.bet >= 25000 && onBigWin) onBigWin(b, 'Rocket', payout, mult);
    broadcast();
  }
  function end() {
    // Whatever happens while closing the round, the next round is always scheduled.
    try { endRound(); } catch (e) { console.error('crash end', e); } finally { setTimeout(newRound, PAUSE_MS); }
  }
  function endRound() {
    round.phase = 'crashed';
    for (const b of round.bets.values()) {
      if (!b.cashedAt && b.tid) T().afterPlay(b.userId, b.tid);
      if (!b.cashedAt && b.currency === 'chips') db.prepare('INSERT INTO plays (user_id, game, bet, payout, detail, server_seed_hash, client_seed, nonce, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(b.userId, 'crash', b.bet, 0, JSON.stringify({ round: round.id, crashed: round.crash }), round.hash, 'round:' + round.id, 0, Date.now());
    }
    history = [{ id: round.id, crash: round.crash, seed: round.seed, hash: round.hash }, ...history].slice(0, 20);
    broadcast();
  }

  function bet(user, amount, auto, tournamentId) {
    if (!round || round.phase !== 'betting') throw Object.assign(new Error('Wait for the next round'), { status: 400 });
    if (round.bets.has(user.id)) throw Object.assign(new Error('You already joined this round'), { status: 400 });
    const b = Math.floor(Number(amount));
    if (!(b >= 1 && b <= 1_000_000)) throw Object.assign(new Error('Bet 1 to 1,000,000 chips'), { status: 400 });
    const a = auto ? Math.max(1.01, Math.floor(Number(auto) * 100) / 100) : null;
    const tid = tournamentId ? Number(tournamentId) : null;
    let currency = 'chips';
    tx(() => { currency = tid ? T().useRound(user, tid, 'crash', b) : 'chips'; adjust(user.id, currency, -b, 'bet:crash', round.id); });
    round.bets.set(user.id, { userId: user.id, username: user.username || short(user.wallet), avatar: user.avatar, bet: b, auto: a, currency, tid });
    broadcast();
  }
  function cashout(user) {
    if (!round || round.phase !== 'running') throw Object.assign(new Error('Round is not running'), { status: 400 });
    const b = round.bets.get(user.id);
    if (!b || b.cashedAt) throw Object.assign(new Error('Nothing to cash out'), { status: 400 });
    const m = multAt(Date.now() - round.startedAt);
    if (m >= round.crash) throw Object.assign(new Error('Too late!'), { status: 400 });
    settle(b, m);
    return { mult: m };
  }

  newRound();
  return { bet, cashout, state: publicState, crashPointFor };
}
const short = (w) => w.slice(0, 4) + '…' + w.slice(-4);

module.exports = { createCrash, crashPointFor, multAt };
