// Token prize payouts: the platform treasury sends your pump.fun token straight to winners' wallets.
//
// Safety design:
//  - The treasury is a HOT wallet that should only hold a few days of prizes. Keep the rest in a
//    cold wallet or a Squads multisig and top it up by hand.
//  - Payouts above PAYOUT_AUTO_APPROVE_MAX wait for an admin to approve them.
//  - A daily cap (PAYOUT_DAILY_CAP) stops a bug or exploit from draining the treasury.
//  - A payout is marked 'sending' before the transfer; if the server dies mid-send it is NOT retried
//    automatically (that could pay twice). An admin checks the explorer and resolves it.
const { db } = require('./db');
const config = require('./config');

let web3, spl;
const libs = () => { web3 = web3 || require('@solana/web3.js'); spl = spl || require('@solana/spl-token'); return { web3, spl }; };

function treasury() {
  const raw = config.payouts.treasurySecret;
  if (!raw) return null;
  const { web3 } = libs();
  let bytes;
  try {
    bytes = raw.trim().startsWith('[') ? Uint8Array.from(JSON.parse(raw)) : (require('bs58').default || require('bs58')).decode(raw.trim());
    return web3.Keypair.fromSecretKey(bytes);
  } catch { throw new Error('TREASURY_SECRET_KEY is not a valid key'); }
}
// The address players pay hosted-cup prizes into: TREASURY_ADDRESS, or the treasury key's own address.
function treasuryAddress() {
  if (config.payouts.treasuryAddress) return config.payouts.treasuryAddress;
  try { return treasury()?.publicKey.toBase58() || null; } catch { return null; }
}
let conn;
// One shared connection. Every RPC call gives up after 20 seconds, so a slow or down RPC provider can't
// leave the deposit check, payout queue or admin page waiting for minutes.
const connection = () => {
  const { web3 } = libs();
  return (conn = conn || new web3.Connection(config.solanaRpc, {
    commitment: 'confirmed', disableRetryOnRateLimit: true,
    fetch: (url, opts) => fetch(url, { ...opts, signal: AbortSignal.timeout(20000) }),
  }));
};
const enabled = () => !!(config.payouts.enabled && config.tokenMint && config.solanaRpc && config.payouts.treasurySecret);

// Called inside the tournament settlement transaction: plain inserts only.
function queue(userId, amount, reason, ref) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(userId);
  const now = Date.now();
  let status = amount <= config.payouts.autoApproveMax ? 'approved' : 'pending';
  let error = null;
  if (/^(DEMO|MAIL)/.test(u.wallet)) { status = 'skipped'; error = 'no wallet linked to this account'; }
  db.prepare('INSERT INTO payouts (user_id, wallet, amount, reason, ref, status, error, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(userId, u.wallet, amount, reason, ref == null ? null : String(ref), status, error, now, now);
}

function sentToday() {
  return db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM payouts WHERE status IN ('sent','sending') AND updated_at > ?").get(Date.now() - 864e5).s;
}

let mintInfo = null;
async function getMintInfo(conn) {
  if (mintInfo) return mintInfo;
  const { web3, spl } = libs();
  const mint = new web3.PublicKey(config.tokenMint);
  const acc = await conn.getAccountInfo(mint);
  if (!acc) throw new Error('Token mint not found on this network');
  // pump.fun tokens may use the classic Token program or Token-2022: read which one owns the mint.
  const programId = acc.owner.equals(spl.TOKEN_2022_PROGRAM_ID) ? spl.TOKEN_2022_PROGRAM_ID : spl.TOKEN_PROGRAM_ID;
  const m = await spl.getMint(conn, mint, 'confirmed', programId);
  mintInfo = { mint, programId, decimals: m.decimals };
  return mintInfo;
}

// Whole tokens -> base units, without floating-point drift (keeps up to 6 decimal places).
function toRaw(amount, decimals) {
  if (!(amount > 0)) throw new Error('Bad amount');
  return BigInt(Math.round(amount * 10 ** Math.min(decimals, 6))) * 10n ** BigInt(Math.max(0, decimals - 6));
}

// Builds the payout transaction. It can only ever move TOKEN_MINT: the mint is fixed by config, never by the caller.
function buildTransfer({ payer, mint, programId, decimals, toWallet, amount }) {
  const { web3, spl } = libs();
  const owner = new web3.PublicKey(toWallet);
  if (!web3.PublicKey.isOnCurve(owner.toBytes())) throw new Error('Winner wallet is not a normal wallet address');
  const from = spl.getAssociatedTokenAddressSync(mint, payer, false, programId);
  const to = spl.getAssociatedTokenAddressSync(mint, owner, false, programId);
  return new web3.Transaction().add(
    // Creates the winner's token account if they don't have one yet (treasury pays the small rent, ~0.002 SOL).
    spl.createAssociatedTokenAccountIdempotentInstruction(payer, to, owner, mint, programId),
    // transferChecked fails on-chain if the mint or decimals don't match, so a wrong token can't be sent by mistake.
    spl.createTransferCheckedInstruction(from, mint, to, payer, toRaw(amount, decimals), decimals, [], programId),
  );
}

async function sendToken(toWallet, amount, onSending) {
  const { web3 } = libs();
  const conn = connection();
  const payer = treasury();
  const { mint, programId, decimals } = await getMintInfo(conn);
  const txn = buildTransfer({ payer: payer.publicKey, mint, programId, decimals, toWallet, amount });
  onSending && onSending(); // from here on the transfer may land on-chain even if we get an error back
  return web3.sendAndConfirmTransaction(conn, txn, [payer], { commitment: 'confirmed' });
}

async function treasuryStatus() {
  if (!config.tokenMint || !config.solanaRpc || !config.payouts.treasurySecret) return { configured: false };
  const { web3, spl } = libs();
  const conn = connection();
  const payer = treasury();
  const { mint, programId, decimals } = await getMintInfo(conn);
  const ata = spl.getAssociatedTokenAddressSync(mint, payer.publicKey, false, programId);
  const [sol, tok] = await Promise.all([conn.getBalance(payer.publicKey), conn.getTokenAccountBalance(ata).catch(() => null)]);
  return { configured: true, enabled: enabled(), address: payer.publicKey.toBase58(), sol: sol / 1e9, tokens: tok ? Number(tok.value.uiAmount) : 0, decimals,
    program: programId.equals(spl.TOKEN_2022_PROGRAM_ID) ? 'Token-2022' : 'Token', sentToday: sentToday(), dailyCap: config.payouts.dailyCap };
}

try { db.exec('ALTER TABLE payouts ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0'); } catch { /* already there */ }
let running = false, lowGasWarned = 0;
const MIN_SOL = Number(process.env.PAYOUT_MIN_SOL || 0.01);
async function processQueue({ onSent } = {}) {
  if (running || !enabled()) return;
  running = true;
  try {
    const rows = db.prepare("SELECT * FROM payouts WHERE status='approved' ORDER BY id LIMIT 10").all();
    if (!rows.length) return;
    // Gas check: every payout costs the treasury ~0.000005 SOL, plus ~0.002 SOL the first time a winner
    // receives the token. If SOL runs low, wait (payouts stay 'approved') instead of failing them.
    const { web3 } = libs();
    const lamports = await connection().getBalance(treasury().publicKey);
    if (lamports < MIN_SOL * 1e9) {
      if (Date.now() - lowGasWarned > 3600e3) { lowGasWarned = Date.now(); console.warn(`payouts paused: treasury has ${lamports / 1e9} SOL, needs at least ${MIN_SOL} SOL for network fees`); }
      return;
    }
    for (const p of rows) {
      if (sentToday() + p.amount > config.payouts.dailyCap) {
        db.prepare("UPDATE payouts SET status='pending', error=?, updated_at=? WHERE id=?").run('daily cap reached: approve again tomorrow', Date.now(), p.id);
        continue;
      }
      // Claim the row first so it can never be sent twice.
      const claimed = db.prepare("UPDATE payouts SET status='sending', updated_at=? WHERE id=? AND status='approved'").run(Date.now(), p.id);
      if (!claimed.changes) continue;
      let sending = false;
      try {
        const sig = await sendToken(p.wallet, p.amount, () => { sending = true; });
        db.prepare("UPDATE payouts SET status='sent', tx_sig=?, error=NULL, updated_at=? WHERE id=?").run(sig, Date.now(), p.id);
        onSent && onSent({ ...p, tx_sig: sig });
      } catch (e) {
        const msg = String(e.message || e).slice(0, 300);
        if (!sending) { // nothing was sent: retry automatically a few times (RPC hiccups), then leave it for an admin
          const tries = (p.attempts || 0) + 1;
          db.prepare('UPDATE payouts SET status=?, attempts=?, error=?, updated_at=? WHERE id=?').run(tries < 5 ? 'approved' : 'pending', tries, 'not sent: ' + msg, Date.now(), p.id);
        }
        else // may or may not have landed: an admin must check the explorer before doing anything
          db.prepare("UPDATE payouts SET status='failed', error=?, updated_at=? WHERE id=?").run('check explorer: ' + msg, Date.now(), p.id);
      }
    }
  } finally { running = false; }
}

function start(opts) { setInterval(() => processQueue(opts).catch((e) => console.error('payouts', e.message)), 20000).unref(); }

function setStatus(id, status, { checkedExplorer = false } = {}) {
  const p = db.prepare('SELECT * FROM payouts WHERE id=?').get(id);
  if (!p) throw Object.assign(new Error('Payout not found'), { status: 404 });
  if (p.status === 'failed' && status === 'approved' && !checkedExplorer)
    throw Object.assign(new Error('This one may already have been sent. Check the treasury on the explorer first, then confirm.'), { status: 409 });
  const allowed = { pending: ['approved', 'rejected'], failed: ['approved', 'rejected', 'sent'], sending: ['sent', 'failed'] };
  if (!(allowed[p.status] || []).includes(status)) throw Object.assign(new Error(`Can't change ${p.status} to ${status}`), { status: 400 });
  const { tx, adjust } = require('./db');
  return tx(() => {
    db.prepare('UPDATE payouts SET status=?, updated_at=? WHERE id=?').run(status, Date.now(), id);
    // A rejected withdrawal was already taken out of the player's balance: put it back.
    if (status === 'rejected' && p.reason === 'withdrawal') adjust(p.user_id, 'token', p.amount, 'withdrawal_refund', id);
    return db.prepare('SELECT * FROM payouts WHERE id=?').get(id);
  });
}

module.exports = { treasuryAddress, connection, libs, queue, processQueue, start, sendToken, buildTransfer, toRaw, getMintInfo, treasuryStatus, setStatus, enabled };
