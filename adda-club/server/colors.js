// Color Rush: a shared round every 30 seconds. Result is a number 0–9.
// 1,3,7,9 = green · 2,4,6,8 = red · 0 = red + violet · 5 = green + violet.
// The round hash is shown before betting; the seed is revealed after.
const crypto = require('crypto');
const { db, tx, adjust } = require('./db');
const T = () => require('./tournaments');

const BET_MS = 25000, SHOW_MS = 5000;
const PAYS = { color: 2.05, colorOnViolet: 1.5, violet: 4.85, number: 9.7, size: 1.94 }; // every bet type ≈ 97% RTP

function colorsOf(n) {
  if (n === 0) return ['red', 'violet'];
  if (n === 5) return ['green', 'violet'];
  return n % 2 ? ['green'] : ['red'];
}
function payoutMult(pick, n) {
  const cs = colorsOf(n);
  if (pick === 'green' || pick === 'red') return cs.includes(pick) ? (cs.includes('violet') ? PAYS.colorOnViolet : PAYS.color) : 0;
  if (pick === 'violet') return cs.includes('violet') ? PAYS.violet : 0;
  if (pick === 'big') return n >= 5 ? PAYS.size : 0;
  if (pick === 'small') return n <= 4 ? PAYS.size : 0;
  if (/^[0-9]$/.test(pick)) return Number(pick) === n ? PAYS.number : 0;
  return 0;
}
const resultFor = (seed) => crypto.createHmac('sha256', seed).update('colors').digest().readUInt32BE(0) % 10;

function createColors(io, { onBigWin } = {}) {
  let round = null, id = 0, history = [];
  const pub = () => round && ({
    id: round.id, phase: round.phase, hash: round.hash, endsAt: round.endsAt, now: Date.now(), pays: PAYS,
    result: round.phase === 'result' ? round.result : undefined, seed: round.phase === 'result' ? round.seed : undefined,
    bets: round.bets.slice(-40).map((b) => ({ username: b.username, avatar: b.avatar, pick: b.pick, amount: b.amount, payout: b.payout })),
    history,
  });
  const broadcast = () => io.to('game:colors').emit('colors:state', pub());

  function next() {
    const seed = crypto.randomBytes(32).toString('hex');
    round = { id: ++id, seed, hash: crypto.createHash('sha256').update(seed).digest('hex'), result: resultFor(seed), phase: 'betting', endsAt: Date.now() + BET_MS, bets: [] };
    broadcast();
    setTimeout(reveal, BET_MS);
  }
  function reveal() {
    // Whatever happens while paying out, the next round is always scheduled.
    try { revealRound(); } catch (e) { console.error('colors reveal', e); } finally { setTimeout(next, SHOW_MS); }
  }
  function revealRound() {
    round.phase = 'result';
    const n = round.result;
    tx(() => {
      for (const b of round.bets) {
        b.payout = Math.floor(b.amount * payoutMult(b.pick, n) + 1e-9);
        if (b.payout > 0) adjust(b.userId, b.currency, b.payout, 'win:colors', round.id);
        if (b.currency === 'chips') db.prepare('INSERT INTO plays (user_id, game, bet, payout, detail, server_seed_hash, client_seed, nonce, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(b.userId, 'colors', b.amount, b.payout, JSON.stringify({ round: round.id, pick: b.pick, result: n }), round.hash, 'round:' + round.id, 0, Date.now());
      }
    });
    for (const b of round.bets) {
      if (b.tid) T().afterPlay(b.userId, b.tid);
      io.to('user:' + b.userId).emit('colors:settled', { pick: b.pick, amount: b.amount, payout: b.payout, result: n, tournamentId: b.tid || null });
      if (b.payout - b.amount >= 25000 && onBigWin) onBigWin(b, 'Color Rush', b.payout, b.payout / b.amount);
    }
    history = [{ id: round.id, n, colors: colorsOf(n), seed: round.seed, hash: round.hash }, ...history].slice(0, 30);
    broadcast();
  }

  function bet(user, { pick, amount, tournamentId }) {
    if (!round || round.phase !== 'betting' || Date.now() > round.endsAt - 1000) throw Object.assign(new Error('Betting closed, wait for the next round'), { status: 400 });
    pick = String(pick);
    if (!['green', 'red', 'violet', 'big', 'small'].includes(pick) && !/^[0-9]$/.test(pick)) throw Object.assign(new Error('Unknown pick'), { status: 400 });
    const a = Math.floor(Number(amount));
    if (!(a >= 1 && a <= 1_000_000)) throw Object.assign(new Error('Bet 1 to 1,000,000'), { status: 400 });
    const tid = tournamentId ? Number(tournamentId) : null;
    if (round.bets.filter((b) => b.userId === user.id).length >= 10) throw Object.assign(new Error('Max 10 bets per round'), { status: 400 });
    const balance = tx(() => {
      const cur = tid ? T().useRound(user, tid, 'colors', a) : 'chips';
      const bal = adjust(user.id, cur, -a, 'bet:colors', round.id);
      round.bets.push({ userId: user.id, username: user.username || user.wallet.slice(0, 4) + '…', avatar: user.avatar, pick, amount: a, currency: cur, tid });
      return bal;
    });
    broadcast();
    return { balance };
  }

  next();
  return { bet, state: pub };
}

module.exports = { createColors, payoutMult, colorsOf, PAYS };
