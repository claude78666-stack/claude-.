// Startup self-check: prints what is set up correctly and what still needs doing before launch.
const config = require('./config');
const payouts = require('./payouts');

async function preflight() {
  const ok = [], warn = [];
  const prod = process.env.NODE_ENV === 'production';
  const { PublicKey, Connection } = require('@solana/web3.js');

  // 1. The token: one fixed mint (contract address) from env. Nothing else is ever read or sent.
  if (!config.tokenMint) warn.push('TOKEN_MINT is empty: set it to your pump.fun contract address (CA). Prizes and the holder badge are off until then.');
  else {
    let valid = true;
    try { new PublicKey(config.tokenMint); } catch { valid = false; warn.push(`TOKEN_MINT "${config.tokenMint}" is not a valid Solana address.`); }
    if (valid && !config.tokenMint.endsWith('pump')) warn.push('TOKEN_MINT does not end in "pump". pump.fun CAs normally do: double-check you copied the right address.');
    if (valid && config.solanaRpc) {
      try {
        const m = await payouts.getMintInfo(new Connection(config.solanaRpc, 'confirmed'));
        ok.push(`Token ${config.tokenSymbol}: ${config.tokenMint} (${m.programId.toBase58().startsWith('TokenzQd') ? 'Token-2022' : 'SPL Token'}, ${m.decimals} decimals) found on chain.`);
      } catch (e) { warn.push(`Could not read TOKEN_MINT on chain: ${e.message}. Is SOLANA_RPC_URL mainnet?`); }
    } else if (valid) ok.push(`Token ${config.tokenSymbol}: ${config.tokenMint}`);
  }
  if (!config.solanaRpc) warn.push('SOLANA_RPC_URL is empty: use a mainnet RPC (e.g. Helius). Needed for prizes and the holder badge.');

  // 2. Logins and admin.
  const live = prod || config.publicUrl.startsWith('https://');
  if (config.demoLogin) (live ? warn : ok).push(live ? 'DEMO_LOGIN=true on a live site: anyone can log in without a wallet. Set DEMO_LOGIN=false.' : 'Demo login is on (fine for local testing only).');
  if (!config.admins.length) warn.push('ADMIN_WALLETS is empty: add your wallet address so you can open the admin page.');

  // 3. Prize payouts and gas.
  if (!config.payouts.enabled) warn.push('PAYOUTS_ENABLED is off: free-cup prizes are recorded and queued, not sent. Turn on after a small test payout.');
  else if (!payouts.enabled()) warn.push('PAYOUTS_ENABLED=true but TOKEN_MINT, SOLANA_RPC_URL or TREASURY_SECRET_KEY is missing.');
  else {
    try {
      const t = await payouts.treasuryStatus();
      ok.push(`Treasury ${t.address}: ${t.sol} SOL, ${t.tokens} ${config.tokenSymbol}.`);
      if (t.sol < 0.05) warn.push(`Treasury has only ${t.sol} SOL. Each prize costs ~0.000005 SOL plus ~0.002 SOL for a winner's first token account. Keep 0.5–1 SOL in it.`);
      if (t.tokens < config.freeroll.prize * config.freeroll.concurrent) warn.push(`Treasury holds ${t.tokens} ${config.tokenSymbol}; one round of free cups pays ${config.freeroll.prize * config.freeroll.concurrent}. Top it up.`);
    } catch (e) { warn.push('Treasury check failed: ' + e.message); }
  }

  // 4. Video calls: phones on mobile data usually need a TURN relay.
  const ice = process.env.ICE_SERVERS || '';
  if (!/turns?:/.test(ice)) warn.push('No TURN server in ICE_SERVERS: video works on most Wi-Fi, but often fails on mobile data and strict networks. Add a TURN server (e.g. Cloudflare Calls TURN, Twilio, or your own coturn).');
  else ok.push('TURN relay configured for video calls.');
  if (!config.publicUrl.startsWith('https://')) (prod ? warn : ok).push(prod ? 'Set PUBLIC_URL to your https:// address (e.g. https://yourdomain.com). It locks wallet sign-in to your domain, and camera, microphone and wallets need HTTPS.' : 'PUBLIC_URL not set (fine locally; required in production).');
  else ok.push(`Sign-in locked to ${new URL(config.publicUrl).host}.`);

  return { ok, warn };
}

async function printPreflight() {
  const { ok, warn } = await preflight();
  for (const m of ok) console.log('  ✓ ' + m);
  for (const m of warn) console.log('  ! ' + m);
  if (!warn.length) console.log('  ✓ Ready for launch.');
}

module.exports = { preflight, printPreflight };
