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
const enabled = () => !!(config.payouts.enabled && config.tokenMint && config.solanaRpc && config.payouts.treasurySecret);

// Called inside the tournament settlement transaction: plain inserts only.
function queue(userId, amount, reason, ref) {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(userId);
  const now = Date.now();
  let status = amount <= config.payouts.autoApproveMax ? 'approved' : 'pending';
  let error = null;
  if (u.wallet.startsWith('DEMO')) { status = 'skipped'; error = 'demo account has no real wallet'; }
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

async function sendToken(toWallet, amount) {
  const { web3, spl } = libs();
  const conn = new web3.Connection(config.solanaRpc, 'confirmed');
  const payer = treasury();
  const { mint, programId, decimals } = await getMintInfo(conn);
  const owner = new web3.PublicKey(toWallet);
  const from = spl.getAssociatedTokenAddressSync(mint, payer.publicKey, false, programId);
  const to = spl.getAssociatedTokenAddressSync(mint, owner, false, programId);
  const raw = BigInt(Math.round(amount * 10 ** Math.min(decimals, 6))) * 10n ** BigInt(Math.max(0, decimals - 6));
  const txn = new web3.Transaction().add(
    // Creates the winner's token account if they don't have one yet (treasury pays the small rent).
    spl.createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, to, owner, mint, programId),
    spl.createTransferCheckedInstruction(from, mint, to, payer.publicKey, raw, decimals, [], programId),
  );
  return web3.sendAndConfirmTransaction(conn, txn, [payer], { commitment: 'confirmed' });
}

async function treasuryStatus() {
  if (!config.tokenMint || !config.solanaRpc || !config.payouts.treasurySecret) return { configured: false };
  const { web3, spl } = libs();
  const conn = new web3.Connection(config.solanaRpc, 'confirmed');
  const payer = treasury();
  const { mint, programId, decimals } = await getMintInfo(conn);
  const ata = spl.getAssociatedTokenAddressSync(mint, payer.publicKey, false, programId);
  const [sol, tok] = await Promise.all([conn.getBalance(payer.publicKey), conn.getTokenAccountBalance(ata).catch(() => null)]);
  return { configured: true, enabled: enabled(), address: payer.publicKey.toBase58(), sol: sol / 1e9, tokens: tok ? Number(tok.value.uiAmount) : 0, decimals,
    program: programId.equals(spl.TOKEN_2022_PROGRAM_ID) ? 'Token-2022' : 'Token', sentToday: sentToday(), dailyCap: config.payouts.dailyCap };
}

let running = false;
async function processQueue({ onSent } = {}) {
  if (running || !enabled()) return;
  running = true;
  try {
    const rows = db.prepare("SELECT * FROM payouts WHERE status='approved' ORDER BY id LIMIT 10").all();
    for (const p of rows) {
      if (sentToday() + p.amount > config.payouts.dailyCap) {
        db.prepare("UPDATE payouts SET status='pending', error=?, updated_at=? WHERE id=?").run('daily cap reached: approve again tomorrow', Date.now(), p.id);
        continue;
      }
      // Claim the row first so it can never be sent twice.
      const claimed = db.prepare("UPDATE payouts SET status='sending', updated_at=? WHERE id=? AND status='approved'").run(Date.now(), p.id);
      if (!claimed.changes) continue;
      try {
        const sig = await sendToken(p.wallet, p.amount);
        db.prepare("UPDATE payouts SET status='sent', tx_sig=?, error=NULL, updated_at=? WHERE id=?").run(sig, Date.now(), p.id);
        onSent && onSent({ ...p, tx_sig: sig });
      } catch (e) {
        // Leave it in 'failed' for an admin: the transfer may or may not have landed.
        db.prepare("UPDATE payouts SET status='failed', error=?, updated_at=? WHERE id=?").run(String(e.message || e).slice(0, 300), Date.now(), p.id);
      }
    }
  } finally { running = false; }
}

function start(opts) { setInterval(() => processQueue(opts).catch((e) => console.error('payouts', e.message)), 20000).unref(); }

function setStatus(id, status) {
  const p = db.prepare('SELECT * FROM payouts WHERE id=?').get(id);
  if (!p) throw Object.assign(new Error('Payout not found'), { status: 404 });
  const allowed = { pending: ['approved', 'rejected'], failed: ['approved', 'rejected', 'sent'], sending: ['sent', 'failed'] };
  if (!(allowed[p.status] || []).includes(status)) throw Object.assign(new Error(`Can't change ${p.status} to ${status}`), { status: 400 });
  db.prepare('UPDATE payouts SET status=?, updated_at=? WHERE id=?').run(status, Date.now(), id);
  return db.prepare('SELECT * FROM payouts WHERE id=?').get(id);
}

module.exports = { queue, processQueue, start, sendToken, treasuryStatus, setStatus, enabled };
