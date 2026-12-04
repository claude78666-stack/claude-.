// All settings come from environment variables. See README.md.
const list = (v, d) => (v || d).split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);

module.exports = {
  port: Number(process.env.PORT || 3000),
  appName: process.env.APP_NAME || 'Adda Club',
  tokenSymbol: process.env.TOKEN_SYMBOL || 'ADDA',
  tokenMint: process.env.TOKEN_MINT || '',            // your pump.fun token's mint address
  solanaRpc: process.env.SOLANA_RPC_URL || '',        // e.g. a Helius RPC URL; used for the holder badge
  holderMin: Number(process.env.HOLDER_MIN || 1),     // tokens needed for the holder badge
  demoLogin: process.env.DEMO_LOGIN === 'true',       // lets you log in without a wallet (dev only)
  admins: list(process.env.ADMIN_WALLETS, '').map((s) => s), // comma-separated wallet addresses

  // Paid (token-entry) tournaments stay OFF until a lawyer has signed off and
  // on-chain deposits/withdrawals have been built and audited. See README.md.
  paidMode: process.env.PAID_MODE === 'true',
  // Countries where paid skill contests are not allowed. Read from the
  // CDN's country header (Cloudflare: CF-IPCountry). Defaults are a starting
  // point only; your lawyer sets the real list.
  paidBlockedCountries: list(process.env.PAID_BLOCKED_COUNTRIES, 'IN,US-AZ,US-AR,US-DE,US-LA,US-MT,US-SC,US-SD,CN,PK,BD,AE,SA'),
  countryHeader: (process.env.COUNTRY_HEADER || 'cf-ipcountry').toLowerCase(),

  startChips: 10000,
  dailyBonus: 5000,
  platformFeePct: Number(process.env.PLATFORM_FEE_PCT || 10),
};
