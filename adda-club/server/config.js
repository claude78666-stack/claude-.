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

  // Free token cups: free to enter, prizes paid by the treasury in the token.
  freeroll: {
    concurrent: Number(process.env.FREEROLL_CONCURRENT || 3),   // free cups running at once
    minutes: Number(process.env.FREEROLL_MINUTES || 60),
    prize: Number(process.env.FREEROLL_PRIZE || 10000),          // tokens per cup, split between the top 10
    rounds: Number(process.env.FREEROLL_ROUNDS || 50),
    maxPlayers: Number(process.env.FREEROLL_MAX_PLAYERS || 1000),
    minAccountAgeH: Number(process.env.FREEROLL_MIN_ACCOUNT_AGE_H || 24), // simple anti-bot rule
    games: (process.env.FREEROLL_GAMES || '').split(',').map((s) => s.trim()).filter(Boolean),
  },
  payouts: {
    enabled: process.env.PAYOUTS_ENABLED === 'true',
    treasurySecret: process.env.TREASURY_SECRET_KEY || '',      // hot wallet; base58 or JSON array. Never commit it.
    autoApproveMax: Number(process.env.PAYOUT_AUTO_APPROVE_MAX || 2000),
    dailyCap: Number(process.env.PAYOUT_DAILY_CAP || 100000),
  },

  startChips: 10000,
  dailyBonus: 5000,
  platformFeePct: Number(process.env.PLATFORM_FEE_PCT || 10),
};
