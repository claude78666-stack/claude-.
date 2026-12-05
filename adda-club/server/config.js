// All settings come from environment variables. See README.md.
const list = (v, d) => (v || d).split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);

const cfg = {
  port: Number(process.env.PORT || 3000),
  appName: process.env.APP_NAME || 'Playmate',
  tokenSymbol: process.env.TOKEN_SYMBOL || 'MATE',
  tokenMint: process.env.TOKEN_MINT || '',            // your pump.fun token's mint address
  solanaRpc: process.env.SOLANA_RPC_URL || '',        // e.g. a Helius RPC URL; used for the holder badge
  holderMin: Number(process.env.HOLDER_MIN || 1),     // tokens needed for the holder badge
  demoLogin: process.env.DEMO_LOGIN === 'true',       // lets you log in without a wallet (dev only)
  admins: (process.env.ADMIN_WALLETS || '').split(',').map((s) => s.trim()).filter(Boolean), // comma-separated wallet addresses (exact, case-sensitive)
  publicUrl: (process.env.PUBLIC_URL || '').replace(/\/+$/, ''), // e.g. https://playmate.fun. Locks the login message to your domain.
  trustProxy: process.env.TRUST_PROXY || 'loopback, linklocal, uniquelocal', // which proxies may set X-Forwarded-For
  cloudflare: process.env.CLOUDFLARE === 'true', // use CF-Connecting-IP (only if the server is reachable ONLY through Cloudflare)

  // Paid (token-entry) tournaments stay OFF until a lawyer has signed off and
  // on-chain deposits/withdrawals have been built and audited. See README.md.
  paidMode: process.env.PAID_MODE === 'true',
  // Countries where paid skill contests are not allowed. Read from the
  // CDN's country header (Cloudflare: CF-IPCountry). Defaults are a starting
  // point only; your lawyer sets the real list.
  paidBlockedCountries: list(process.env.PAID_BLOCKED_COUNTRIES, 'IN,US-AZ,US-AR,US-DE,US-LA,US-MT,US-SC,US-SD,CN,PK,BD,AE,SA'),
  countryHeader: (process.env.COUNTRY_HEADER || 'cf-ipcountry').toLowerCase(),

  // Tournaments are token-entry skill contests only. Free cups, player-hosted cups and chip
  // tournaments are retired; this switch only exists so their old code paths can still be tested.
  freeTournaments: process.env.FREE_TOURNAMENTS === 'true',
  // In a local demo (DEMO_LOGIN) every demo account gets this many test tokens so tournaments can be tried. Not real money.
  demoTokens: Number(process.env.DEMO_TOKENS || 20000),

  // Free token cups: free to enter, prizes paid by the treasury in the token.
  freeroll: {
    concurrent: Number(process.env.FREEROLL_CONCURRENT || 3),   // free cups running at once
    minutes: Number(process.env.FREEROLL_MINUTES || 60),
    prize: Number(process.env.FREEROLL_PRIZE || 10000),          // tokens per cup, split between the top 10
    rounds: Number(process.env.FREEROLL_ROUNDS || 50),
    maxPlayers: Number(process.env.FREEROLL_MAX_PLAYERS || 1000),
    minAccountAgeH: Number(process.env.FREEROLL_MIN_ACCOUNT_AGE_H || 24), // simple anti-bot rule
    games: (process.env.FREEROLL_GAMES || '').split(',').map((s) => s.trim()).filter(Boolean),
    // Anti-farming. A wallet is free to create, so free prizes need limits:
    // Off by default: "must hold the token" means "must buy something to enter", which can turn a free cup into a lottery. Ask a lawyer first.
    requireHolder: process.env.FREEROLL_REQUIRE_HOLDER === 'true',
    maxPerIp: Number(process.env.FREEROLL_MAX_PER_IP || 3),          // accounts from one IP address per cup
    maxWinsPerDay: Number(process.env.FREEROLL_MAX_WINS_PER_DAY || 3), // paid places one wallet can take per 24h
  },
  payouts: {
    enabled: process.env.PAYOUTS_ENABLED === 'true',
    treasurySecret: process.env.TREASURY_SECRET_KEY || '',      // hot wallet; base58 or JSON array. Never commit it.
    treasuryAddress: process.env.TREASURY_ADDRESS || '',     // public address only; defaults to the secret key's address
    autoApproveMax: Number(process.env.PAYOUT_AUTO_APPROVE_MAX || 2000),
    dailyCap: Number(process.env.PAYOUT_DAILY_CAP || 100000),
  },

  // Cups that players host: free for players to enter, the host pays the prize in the token.
  hosted: {
    feePct: Number(process.env.HOST_FEE_PCT ?? process.env.PLATFORM_FEE_PCT ?? 10), // shown to the host before they pay
    minPrize: Number(process.env.HOST_MIN_PRIZE || 100),
    maxPrize: Number(process.env.HOST_MAX_PRIZE || 100000000),
    fundMinutes: Number(process.env.HOST_FUND_MINUTES || 60),  // an unpaid cup is cancelled after this
    maxActivePerHost: Number(process.env.HOST_MAX_ACTIVE || 3),
  },

  // Deposits into and withdrawals out of the in-app token balance.
  wallet: {
    minDeposit: Number(process.env.DEPOSIT_MIN || 10),
    maxDeposit: Number(process.env.DEPOSIT_MAX || 10000000),
    depositMinutes: Number(process.env.DEPOSIT_MINUTES || 60),          // how long a payment request stays open
    minWithdraw: Number(process.env.WITHDRAW_MIN || 10),
    withdrawDailyMax: Number(process.env.WITHDRAW_DAILY_MAX || 1000000), // per player, per 24h
  },

  // Gifts between players, in tokens. The platform keeps feePct of each gift.
  // Video rooms are peer-to-peer (each person sends video to every other person), so quality drops as rooms grow.
  partyMax: Math.min(20, Math.max(2, Number(process.env.PARTY_MAX) || 20)),
  gifts: {
    feePct: Number(process.env.GIFT_FEE_PCT ?? 5),
    min: Number(process.env.GIFT_MIN || 1),
    dailyMax: Number(process.env.GIFT_DAILY_MAX || 100000), // tokens one player can send in 24h
  },

  startChips: 10000,
  dailyBonus: 5000,
  platformFeePct: Number(process.env.PLATFORM_FEE_PCT || 10),
};
// Test money: a local demo with no real token configured. Only then do demo accounts get test tokens and
// skip the paid-mode checks, so test tokens can never be won from and withdrawn as real ones.
cfg.testMoney = cfg.demoLogin && !cfg.tokenMint;
module.exports = cfg;
