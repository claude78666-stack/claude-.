// Cups that players host.
//
// Anyone signed in with a wallet can run a cup on any house game. Players enter FREE (so a chance
// game stays a free contest, not a bet). The host pays the whole prize up front, and it can only be
// paid in the platform's own token (TOKEN_MINT): the server checks the payment on-chain before the
// cup goes live, and pays the winners from the treasury when it ends.
//
// The host pays the prize pool. The platform keeps HOST_FEE_PCT of the pool as its commission and the
// winners share the rest. Pool, commission and what winners get are shown to the host before they pay
// and on the cup itself ("after 10% fee"), like every other lobby. Set HOST_FEE_PCT=0 for no commission.
//
// Paying: the cup gets a one-off "reference" key. The host's wallet pays with a Solana Pay link
// (solana:<treasury>?amount=..&spl-token=<mint>&reference=<ref>), and the server finds the payment
// by that reference. A payment only counts if it:
//   - succeeded on-chain and is newer than the cup,
//   - moved at least the full amount of TOKEN_MINT (no other token) into the treasury,
//   - came out of the host's own wallet,
//   - hasn't already funded another cup.
const crypto = require('crypto');
const { db, tx } = require('./db');
const config = require('./config');
const tourn = require('./tournaments');
const payouts = require('./payouts');
const G = () => require('./games');

const DURATIONS = { '30m': 30, '1h': 60, '3h': 180, '24h': 1440 };
const SEATS = [5, 10, 50, 100, 500];
const ROUNDS = [20, 30, 50];
const err = (msg, status = 400) => Object.assign(new Error(msg), { status });
const round6 = (n) => Math.floor(n * 1e6) / 1e6;

// Real on-chain payments need the token, an RPC and the treasury address. Without them (a local demo),
// a demo sign-in can press "Simulate payment" instead.
const onChain = () => !!(config.tokenMint && config.solanaRpc && payouts.treasuryAddress());
const canSimulate = () => !onChain() && config.demoLogin;

// pool = what the host pays; fee = the platform's share of it; prize = what the winners share.
function quote(pool) {
  const total = round6(Number(pool));
  const fee = round6((total * config.hosted.feePct) / 100);
  return { total, fee, feePct: config.hosted.feePct, prize: round6(total - fee) };
}

function options() {
  return {
    games: G().CATALOG.map((g) => ({ id: g.id, name: g.name })), durations: Object.keys(DURATIONS), seats: SEATS, rounds: ROUNDS,
    feePct: config.hosted.feePct, minPrize: config.hosted.minPrize, maxPrize: config.hosted.maxPrize, symbol: config.tokenSymbol,
    mint: config.tokenMint || null, onChain: onChain(), canSimulate: canSimulate(), fundMinutes: config.hosted.fundMinutes,
  };
}

function create(user, body = {}) {
  if (!config.freeTournaments) throw Object.assign(new Error(`Free cups have ended. Every tournament now has a $${config.tokenSymbol} entry.`), { status: 410 });
  if (!onChain() && !canSimulate()) throw err('Hosting cups opens once the token and treasury are set up');
  if (!config.demoLogin && String(user.wallet).startsWith('DEMO')) throw err('Sign in with a wallet to host a cup', 403);
  const game = G().CATALOG.find((g) => g.id === body.game);
  if (!game) throw err('Pick a game');
  const title = String(body.title || '').replace(/\s+/g, ' ').trim();
  if (title.length < 3 || title.length > 40) throw err('Give your cup a name of 3–40 characters');
  const minutes = DURATIONS[body.duration];
  if (!minutes) throw err('Pick how long the cup runs');
  const max = Number(body.maxPlayers);
  if (!SEATS.includes(max)) throw err('Pick how many players can join');
  const rounds = Number(body.rounds);
  if (!ROUNDS.includes(rounds)) throw err('Pick how many rounds each player gets');
  const q = quote(body.pool ?? body.prize);
  if (!(q.total >= config.hosted.minPrize) || q.total > config.hosted.maxPrize)
    throw err(`The prize pool must be ${config.hosted.minPrize.toLocaleString('en-US')}–${config.hosted.maxPrize.toLocaleString('en-US')} $${config.tokenSymbol}`);
  return tx(() => {
    const active = db.prepare("SELECT COUNT(*) AS n FROM tournaments WHERE kind='hosted' AND host_id=? AND status IN ('funding','live')").get(user.id).n;
    if (active >= config.hosted.maxActivePerHost) throw err(`You can run ${config.hosted.maxActivePerHost} cups at a time`);
    const { web3 } = onChain() ? payouts.libs() : {};
    const ref = web3 ? web3.Keypair.generate().publicKey.toBase58() : 'demo-' + crypto.randomBytes(8).toString('hex');
    const id = tourn.insertT({
      kind: 'hosted', game: game.id, currency: 'chips', fee: 0, max, window: minutes * 60000, status: 'funding', feePct: q.feePct,
      prize: q.prize, prizeCurrency: 'token', stack: tourn.CHANCE_RULES.start_stack, rounds,
      minBet: tourn.CHANCE_RULES.min_bet, maxBet: tourn.CHANCE_RULES.max_bet,
      hostId: user.id, title, inviteCode: body.inviteOnly ? crypto.randomBytes(5).toString('hex') : null,
      fundingRef: ref, deposit: q.total, hostFee: q.fee,
    });
    return { id, ...payInfo(db.prepare('SELECT * FROM tournaments WHERE id=?').get(id)) };
  });
}

function own(user, id) {
  const t = db.prepare("SELECT * FROM tournaments WHERE id=? AND kind='hosted'").get(id);
  if (!t) throw err('Cup not found', 404);
  if (t.host_id !== user.id) throw err('Only the host can do that', 403);
  return t;
}

function payInfo(t) {
  const to = payouts.treasuryAddress();
  const p = new URLSearchParams({ amount: String(t.deposit), 'spl-token': config.tokenMint || '', reference: t.funding_ref,
    label: 'Playmate', message: `Prize pool for "${t.title}" (winners share ${t.prize_amount} after the ${t.fee_pct}% fee)` });
  return {
    status: t.status, title: t.title, prize: t.prize_amount, fee: t.host_fee, feePct: t.fee_pct, total: t.deposit, symbol: config.tokenSymbol,
    mint: config.tokenMint || null, to, reference: t.funding_ref, url: onChain() ? `solana:${to}?${p}` : null,
    payBy: t.created_at + config.hosted.fundMinutes * 60000, canSimulate: canSimulate(), fundedSig: t.funded_sig,
  };
}
const pay = (user, id) => payInfo(own(user, id));

async function qrSvg(user, id) {
  const info = pay(user, id);
  if (!info.url) throw err('No payment link in demo mode');
  return require('qrcode').toString(info.url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0e0a1f', light: '#ffffff' } });
}

// Marks a cup paid. Runs in one transaction; the unique index on funded_sig stops a payment funding two cups.
function markFunded(t, sig) {
  return tx(() => {
    const cur = db.prepare('SELECT * FROM tournaments WHERE id=?').get(t.id);
    if (cur.funded_sig) return cur;
    if (db.prepare('SELECT 1 FROM tournaments WHERE funded_sig=?').get(sig)) throw err('That payment already paid for another cup');
    // A payment already credited as a wallet deposit can't also pay for (or be refunded from) a cup.
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='deposits'").get() && db.prepare('SELECT 1 FROM deposits WHERE tx_sig=?').get(sig)) throw err('That payment has already been used');
    const now = Date.now();
    if (cur.status === 'funding') {
      db.prepare("UPDATE tournaments SET status='live', funded_sig=?, starts_at=?, ends_at=? WHERE id=?").run(sig, now, now + cur.play_window_ms, t.id);
      if (cur.host_fee > 0) db.prepare("INSERT INTO ledger (user_id, currency, amount, reason, ref, created_at) VALUES (NULL,'token',?,?,?,?)").run(cur.host_fee, 'host_fee', String(t.id), now);
    } else {
      // Paid after the cup was cancelled: give the whole payment back.
      db.prepare("UPDATE tournaments SET status='refunded', funded_sig=? WHERE id=?").run(sig, t.id);
      payouts.queue(cur.host_id, cur.deposit, 'cup_refund', t.id);
    }
    return db.prepare('SELECT * FROM tournaments WHERE id=?').get(t.id);
  });
}

// Checks one transaction against the cup. Returns null when it is a valid payment, or the reason it isn't.
async function checkPayment(conn, sig, t, hostWallet) {
  const txn = await conn.getParsedTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
  if (!txn) return 'Transaction not found yet. Wait a few seconds and check again';
  if (txn.meta?.err) return 'That transaction failed on-chain';
  if (txn.blockTime && txn.blockTime * 1000 < t.created_at - 120000) return 'That payment was made before this cup was created';
  const { decimals } = await payouts.getMintInfo(conn);
  const change = (owner) => {
    const sum = (list) => (list || []).filter((b) => b.mint === config.tokenMint && b.owner === owner)
      .reduce((a, b) => a + BigInt(b.uiTokenAmount.amount), 0n);
    return sum(txn.meta.postTokenBalances) - sum(txn.meta.preTokenBalances);
  };
  if (change(payouts.treasuryAddress()) < payouts.toRaw(t.deposit, decimals)) return `That payment didn't send the full ${t.deposit} $${config.tokenSymbol} to the cup`;
  if (change(hostWallet) >= 0n) return "That payment didn't come from your wallet";
  return null;
}

const lastCheck = new Map();
setInterval(() => { const now = Date.now(); for (const [k, t] of lastCheck) if (now - t > 60e3) lastCheck.delete(k); }, 600e3).unref(); // forget old entries
async function verify(user, id, { signature } = {}) {
  const t = own(user, id);
  if (t.funded_sig) return payInfo(t);
  if (!['funding', 'cancelled'].includes(t.status)) throw err('This cup is not waiting for a payment');
  if (!onChain()) throw err('Payments are checked on-chain once the token is set up. In the demo use "Simulate payment"');
  if (Date.now() - (lastCheck.get(id) || 0) < 3000) throw err('Checking… try again in a few seconds', 429);
  lastCheck.set(id, Date.now());
  try { return await findAndFund(t, user, signature); }
  catch (e) { if (e.status) throw e; console.error('cup payment check', e.message); throw err("Couldn't reach the Solana network. Try again in a moment", 503); }
}
async function findAndFund(t, user, signature) {
  const conn = payouts.connection();
  let sig = null, why = 'No payment found yet. After paying, wait a few seconds and check again';
  if (signature) {
    if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(String(signature))) throw err("That doesn't look like a transaction signature");
    why = await checkPayment(conn, String(signature), t, user.wallet);
    if (!why) sig = String(signature);
  } else {
    const { web3 } = payouts.libs();
    const found = await conn.getSignaturesForAddress(new web3.PublicKey(t.funding_ref), { limit: 10 }, 'confirmed');
    for (const s of found) {
      if (s.err) continue;
      const r = await checkPayment(conn, s.signature, t, user.wallet);
      if (!r) { sig = s.signature; break; }
      why = r;
    }
  }
  if (!sig) throw err(why, 402);
  return payInfo(markFunded(t, sig));
}

// Local demo only (no token configured, demo sign-in on): pretend the host paid.
function simulate(user, id) {
  if (!canSimulate()) throw err('Real payments only', 403);
  const t = own(user, id);
  if (t.status !== 'funding') throw err('This cup is not waiting for a payment');
  return payInfo(markFunded(t, 'demo-' + crypto.randomBytes(16).toString('hex')));
}

// The host can call off a cup before it's paid, or after it's paid while nobody has joined (full refund).
function cancel(user, id) {
  return tx(() => {
    const t = own(user, id);
    if (t.status === 'funding') {
      db.prepare("UPDATE tournaments SET status='cancelled' WHERE id=?").run(id);
      return { ok: true, refunded: 0 };
    }
    if (t.status !== 'live') throw err('This cup has already ended');
    if (db.prepare('SELECT 1 FROM entries WHERE tournament_id=?').get(id)) throw err('Players have joined: the cup has to run to the end');
    db.prepare("UPDATE tournaments SET status='refunded' WHERE id=?").run(id);
    payouts.queue(user.id, t.deposit, 'cup_refund', id);
    if (t.host_fee > 0) db.prepare("INSERT INTO ledger (user_id, currency, amount, reason, ref, created_at) VALUES (NULL,'token',?,?,?,?)").run(-t.host_fee, 'host_fee_refund', String(id), Date.now());
    return { ok: true, refunded: t.deposit };
  });
}

// Opening an invite link: anyone with the code can see and join the cup.
function byInvite(id, code, userId) {
  const t = db.prepare("SELECT * FROM tournaments WHERE id=? AND kind='hosted'").get(id);
  if (!t || !t.invite_code || t.invite_code !== String(code || '')) throw err('This invite link is not valid', 404);
  return tourn.get(id, userId);
}

module.exports = { options, quote, create, pay, qrSvg, verify, simulate, cancel, byInvite, checkPayment, DURATIONS };
