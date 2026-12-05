// Live USD price of the token, used to turn dollar entry fees into token amounts.
// Order: TOKEN_PRICE_USD (fixed, for tests or a manual override) → DexScreener's deepest pool for
// TOKEN_MINT, refreshed every minute → a made-up demo price when DEMO_LOGIN is on. Otherwise unknown.
const config = require('./config');

const fixed = Number(process.env.TOKEN_PRICE_USD || 0);
const DEMO_PRICE = 0.01;
const STALE_MS = 10 * 60 * 1000;
let live = null; // { usd, at }

async function refresh() {
  if (fixed > 0 || !config.tokenMint) return;
  try {
    const r = await fetch('https://api.dexscreener.com/latest/dex/tokens/' + encodeURIComponent(config.tokenMint), { signal: AbortSignal.timeout(8000) });
    // Only pools where our token is the one being priced (priceUsd is always the base token's price).
    const pairs = ((await r.json()).pairs || []).filter((p) => p.chainId === 'solana' && p.baseToken?.address === config.tokenMint && Number(p.priceUsd) > 0);
    pairs.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
    if (pairs[0]) live = { usd: Number(pairs[0].priceUsd), at: Date.now() };
  } catch { /* keep the last price; it goes stale after STALE_MS */ }
}

function get() {
  if (fixed > 0) return { usd: fixed, source: 'fixed', at: Date.now() };
  if (live && Date.now() - live.at < STALE_MS) return { usd: live.usd, source: 'live', at: live.at };
  if (config.demoLogin && !config.tokenMint) return { usd: DEMO_PRICE, source: 'demo', at: Date.now() };
  return null;
}
// Tokens needed for a dollar amount, rounded up to 4 significant figures so the number is readable.
function tokensFor(usd) {
  const p = get();
  if (!p || !(usd > 0)) return null;
  const raw = usd / p.usd, mag = 10 ** (Math.floor(Math.log10(raw)) - 3);
  return Math.round(Math.ceil(raw / mag - 1e-9) * mag * 1e6) / 1e6;
}
function start() { refresh(); setInterval(refresh, 60000).unref(); }

module.exports = { get, tokensFor, start, refresh };
