# Playmate ❤️

A social games platform: email sign-up (Solana wallet optional), Instagram-style feed, chat, video party rooms,
48 free-chip house games, Ludo, Spades and Gin Rummy vs the computer, **paid $MATE skill tournaments** (no free tournaments), and
token prizes straight to winners' wallets.

- **Launching? Follow [`LAUNCH.md`](LAUNCH.md)** (domain, hosting, wallets, first payout, safety).
- New screens (landing, phone preview, video call, stories/streaks/Discover, all games, Ludo and the card tables): [`docs/screens/`](docs/screens/)
- Phone and desktop screenshots: [`docs/layouts/index.html`](docs/layouts/index.html) (or `docs/layouts/board.png`)
- How similar sites work (Stake.us, Shuffle, Rollbit) and the legal notes: [`docs/research.md`](docs/research.md)

## Run it on your computer

1. Install **Node.js 22.13 or newer** (the LTS version from [nodejs.org](https://nodejs.org)).
2. Download this branch as a ZIP (GitHub: **Code → Download ZIP**) and unzip it.
3. Open the `adda-club` folder and double-click:
   - **Windows:** `start.bat`
   - **Mac:** `start.command` (the first time, right-click → **Open**, because it came from the internet)
4. Your browser opens **http://localhost:3000**. Tap **Connect wallet → Demo login**, type any name, and play.
   Keep the black window open while you use it; close it to stop. Everything you do is saved in `adda-club/data/`.

From a terminal it's the same thing:

```bash
cd adda-club
npm install
npm run dev        # http://localhost:3000, demo sign-in on
npm test           # payout (RTP) simulation + game logic tests
```

`npm run dev` turns on demo sign-in (no wallet needed). **Never use it for the real site**: production runs `npm start`
with `DEMO_LOGIN=false` (see [`LAUNCH.md`](LAUNCH.md)).

## What's in it

| Area | Features |
|---|---|
| Login | Phantom / Solflare / Backpack. User signs a free message; server verifies the signature. No keys or funds touch the server. |
| Holder badge | If `TOKEN_MINT` + `SOLANA_RPC_URL` are set, wallets holding ≥ `HOLDER_MIN` tokens get a "holder" badge. |
| Discover (18+) | Tinder-style swiping to find **Playmates** (friends to play with) or **Dating**. Up to 6 photos, favourite games, interests, a one-line prompt. Drag or use ✕ ★ ❤ (keys ← ↑ →). Mutual like = "It's a match!" with one tap to chat or open a video room together. Shared games ranked first, "likes you" counter, 100 likes / 3 super likes a day, block (both ways), report, hide from Discover. Birth date checked on the server and locked once set; only age is shown. |
| Landing | Guests see a full website: animated phone preview (Discover, video room, stories, streaks), games marquee, feature grid, "Best on your phone" with Open in Phantom / Solflare and a QR code, token CA box, FAQ. Photos are licensed stock, labelled as illustrative ([credits](docs/photo-credits.md)). |
| Stories & streaks | 24-hour photo stories (everyone or friends only), who-viewed list, replies go to DMs, 😘 quick reply. Snapchat-style 🔥 streaks: both people message each day to grow it, ⏳ when it ends tonight, best streak kept. |
| Feed | Posts with photos, likes, comments, follow, "For you" / "Following", share a win (with its fairness proof), report, delete. |
| Feed extras | Challenge cards (a shared win becomes a "beat it" card with a Play button), polls, #hashtags with tag pages and an Explore grid, tournament and results cards, a suggested-reels row, and "join my video room" cards from friends (only when the room is opened to friends). |
| Accounts | **Email is the main way in:** email, phone number, password and a username (`server/accounts.js`). One account per email and per phone, one username per account, and the username can never be changed (said on the sign-up form and confirmed before creating). Passwords are stored as salted scrypt hashes; wrong guesses and new accounts are rate-limited. Connecting a Solana wallet is optional: log in with one instead, or link one to an email account later (Edit profile). Emails and phone numbers are not verified yet and there is no password reset: both need an email/SMS provider. |
| Gifts | A 🎁 Gift button on every profile sends tokens from your balance to another player: eight preset gifts or any amount, with an optional message. The platform keeps `GIFT_FEE_PCT` (5%) as a transaction fee, shown before sending; the receiver gets the rest and a live notification. Limits: `GIFT_MIN`, `GIFT_DAILY_MAX`; no gifts to yourself or between blocked players. |
| Wallet (deposits and withdrawals) | `#/wallet`. **Deposit:** enter dollars or tokens, get a Solana Pay QR/link with a one-off reference; the server finds the payment on-chain and credits what actually arrived, only if it is `TOKEN_MINT`, went to the treasury, came from the player's signed-in wallet and wasn't used before. A background sweep credits payments that land after the page is closed. **Withdraw:** the amount leaves the balance at once and is queued as a payout to the signed-in wallet only; up to `PAYOUT_AUTO_APPROVE_MAX` goes automatically, more waits for an admin, `PAYOUT_DAILY_CAP` and `WITHDRAW_DAILY_MAX` apply. A waiting withdrawal can be cancelled; a rejected one is refunded. Deposits need `PAID_MODE=true` and an allowed region. In a local demo with no token set, both are simulated. |
| Chat | Global lobby, a room per game, tournament rooms, direct messages, big-win announcements, rate limit, word filter. |
| Party rooms | Video + voice for up to 20 people (WebRTC, peer-to-peer; video quality steps down automatically as the room grows, and broken links reconnect on their own). The call stays docked while everyone moves between games, and shows what each person is playing. |
| House games (free chips) | 48 games. Live rounds: Rocket (crash), Color Rush. Cards: Blackjack, Three Card Poker, Casino War, Red Dog, Casino Hold'em, Video Poker (Jacks or Better), Baccarat, Hi-Lo, Dragon Tiger, Bull Bull, Lucky 7 Card, 32 Cards. Wheels: Roulette, Money Wheel, Car Roulette, Zoo Roulette, Lucky Wheel. Dice & numbers: Craps, Hot Dice, Pick 3, Chuck-a-Luck, Over/Under 7, Sic Bo, Fan Tan, Dice, Keno, Limbo, Coin Flip. Arcade & slots: Speed Bingo, Shell Game, Mines, Tower, Balloon, Road Cross, Plinko, Lucky Fishing, Scratch Card, Gem Match, Fruit Slots, Lucky 777, Lucky Racers. Sports: Home Run Derby, Hot Hand (basketball), Field Goal, Bowling, Penalty Shootout. 96–99.5% RTP, all provably fair, each with its own Sit & Go and cup. |
| Board & table games | Ludo (you vs 3 computer players), Cutthroat Spades (you vs 3 bots) and Gin Rummy (you vs the computer). Free play in the browser: no chips, nothing to win or lose. |
| Tournaments | **Paid only: there are no free tournaments.** Every tournament has a $MATE entry fee and is a skill game (Math Sprint or 2048 Speed Run). Entries are priced in dollars ($1 / $5 / $10 / $50) and converted to tokens at the live price (DexScreener, deepest pool for `TOKEN_MINT`, refreshed every minute; `TOKEN_PRICE_USD` overrides it). The token amount locks when a lobby's first player joins, so everyone in it pays the same. The balance pill opens a dropdown with tokens, dollar value and price. Lobbies of 2 / 5 / 10 / 20, one timed attempt each, the server replays every run to check the score, top places split the pool, platform keeps `PLATFORM_FEE_PCT`. All other games are solo play with free chips. With `DEMO_LOGIN=true`, demo accounts get `DEMO_TOKENS` (20000) test tokens at a made-up demo price of $0.01 to try them. |
| Rewards & admin | "My rewards" lists every token prize with status and explorer link. Admin page: treasury balance, approve/reject payouts, reports, bans. |
| Other | Daily free-chip bonus, leaderboards, profiles, admin reports/ban/stats, mobile layout. |

## The legal model built into the code

These rules are enforced by the server, not just written down:

1. **Chips are free and worthless.** They can't be bought with the token and can't be cashed out.
   All chance games (cards vs dealer, Rocket, slots, roulette…) use chips only.
   *Never add a way to buy chips or convert them to the token.* That would turn every chance game into gambling.
2. **Token entry fees exist only for skill games** (`SKILL_ONLY` in `server/tournaments.js`). Entry fee + prize + chance = gambling, so chance games can never be added there.
3. **Token tournaments are off** until `PAID_MODE=true`, and are blocked by region (`PAID_BLOCKED_COUNTRIES`, read from Cloudflare's `CF-IPCountry` / `cf-region-code` headers). The default list is a starting point. **Your lawyer decides the real list.**
4. The platform takes a fixed fee from tournament pools and never plays against users in token games.
5. **Chance games never pay or take tokens.** They are solo, free-chip games. The old free cups, player-hosted cups and chip tournaments are retired; their code only runs with `FREE_TOURNAMENTS=true` (used by the tests) and unstarted lobbies are refunded and closed at startup.

### Token payouts (`server/payouts.js`)

- The **treasury is a hot wallet** (`TREASURY_SECRET_KEY`). Keep only a few days of prizes in it; keep the rest in a cold wallet or a Squads multisig and top it up by hand. Fund it from pump.fun creator fees / a reserved share of supply.
- Prizes up to `PAYOUT_AUTO_APPROVE_MAX` send automatically; bigger ones wait for an admin.
- `PAYOUT_DAILY_CAP` limits the total sent per 24 h, so a bug can't drain the wallet.
- Each payout is marked `sending` before the transfer. A failure **before** anything is sent retries automatically (up to 5 times). A failure **after** sending is never retried: an admin checks the explorer first (the admin page makes you confirm), so nobody gets paid twice.
- If the treasury's SOL drops below `PAYOUT_MIN_SOL`, payouts pause and the logs warn you.
- Anti-bot: only real wallets with accounts older than `FREEROLL_MIN_ACCOUNT_AGE_H` can join free cups and only those who played all their rounds get prizes. At most `FREEROLL_MAX_PER_IP` accounts per IP per cup, and `FREEROLL_MAX_WINS_PER_DAY` paid places per wallet per day. Demo accounts are skipped.
- Works with classic SPL Token and Token-2022 mints; creates the winner's token account if needed.
- ⚠️ **The on-chain transfer has not been tested yet** (the devnet faucet was closed when this was built). Before mainnet: create a test token on devnet, set `SOLANA_RPC_URL` to devnet, fund the treasury, run one free cup, and check the transaction on the explorer.

Before switching `PAID_MODE` on you need: a lawyer's sign-off on skill-gaming rules where you operate, terms of service, age checks, KYC above set thresholds, and the deposit/withdrawal system (`server/wallet.js`) tested on-chain and audited.

## Not built yet (next milestones)

- **Hardening deposits and withdrawals before real money.** They are built (`server/wallet.js`) but have only been tested against a fake RPC, never on devnet or mainnet. Before `PAID_MODE`: test a real deposit and withdrawal on devnet, get the code audited, keep only a few days of funds in the hot treasury (rest in cold storage or a Squads multisig), and add KYC above set thresholds.
- **Multiplayer tables**: Ludo, Spades and Gin Rummy with friends (today they are vs the computer), Poker between players (chips only), and Checkers.
- **TURN server** for video (`ICE_SERVERS`). Without one, roughly 10–20% of users on strict networks can't connect video. Use coturn, Twilio, or switch to LiveKit for larger rooms.
- Server-authoritative 2048 moves and bot detection for high-stakes tournaments (today the client knows the tile seed).
- Postgres + Redis instead of SQLite when you scale past one server.
- Discover before launch: photo moderation (e.g. an image-safety API), ID/selfie verification badge, location by distance instead of free-text city.
- Push notifications, image hosting on R2/S3 instead of the database.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | 3000 | |
| `APP_NAME` / `TOKEN_SYMBOL` | Playmate / MATE | Branding: change these to rename the site and token |
| `TOKEN_MINT` | – | Your pump.fun token's mint address |
| `SOLANA_RPC_URL` | – | RPC used for the holder badge (e.g. Helius) |
| `HOLDER_MIN` | 1 | Tokens needed for the badge |
| `ADMIN_WALLETS` | – | Comma-separated admin wallet addresses (exact) |
| `PUBLIC_URL` | – | Your https address. Wallet sign-in messages are locked to it |
| `TRUST_PROXY` | loopback, linklocal, uniquelocal | Proxies allowed to set the client IP |
| `CLOUDFLARE` | false | Use `CF-Connecting-IP` (only if the server is reachable only via Cloudflare) |
| `PAID_MODE` | false | Enables token tournaments (see above) |
| `DEPOSIT_MIN` / `DEPOSIT_MAX` | 10 / 10000000 | Deposit limits, in tokens |
| `DEPOSIT_MINUTES` | 60 | How long a deposit request stays open |
| `WITHDRAW_MIN` / `WITHDRAW_DAILY_MAX` | 10 / 1000000 | Smallest withdrawal / most one player can withdraw in 24h, in tokens |
| `GIFT_FEE_PCT` | 5 | Platform's share of every gift |
| `GIFT_MIN` / `GIFT_DAILY_MAX` | 1 / 100000 | Smallest gift / most one player can send in 24h, in tokens |
| `FREE_TOURNAMENTS` | false | Brings back the retired free cups, player cups and chip tournaments. Leave off. |
| `TOKEN_PRICE_USD` | (live) | Fixed token price in dollars; leave empty to use the live price |
| `DEMO_TOKENS` | 20000 | Test tokens given to demo accounts (only with `DEMO_LOGIN=true`) |
| `PAID_BLOCKED_COUNTRIES` | IN, some US states, … | Regions where token tournaments are refused |
| `PLATFORM_FEE_PCT` | 10 | Cut of each tournament pool |
| `HOST_FEE_PCT` | `PLATFORM_FEE_PCT` | Platform's share of a hosted cup's pool, shown before paying and on the cup (0 = none) |
| `HOST_MIN_PRIZE` / `HOST_MAX_PRIZE` | 100 / 100000000 | Pool limits for hosted cups, in tokens |
| `TREASURY_ADDRESS` | key's address | Where hosts pay cup prizes |
| `FREEROLL_CONCURRENT` | 3 | Free $MATE cups running at once |
| `FREEROLL_MINUTES` / `FREEROLL_ROUNDS` | 60 / 50 | Length of a free cup / rounds per player |
| `FREEROLL_PRIZE` | 10000 | Tokens per free cup, split 30/20/12/8/6/5/5/5/5/4 % |
| `FREEROLL_MAX_PLAYERS` | 1000 | |
| `FREEROLL_MIN_ACCOUNT_AGE_H` | 24 | Accounts younger than this don't get token prizes |
| `FREEROLL_GAMES` | all | Comma-separated games the free cups rotate through |
| `FREEROLL_MAX_PER_IP` / `FREEROLL_MAX_WINS_PER_DAY` | 3 / 3 | Anti-farming limits |
| `FREEROLL_REQUIRE_HOLDER` | false | Require holding the token to enter (legal risk, see above) |
| `PAYOUTS_ENABLED` | false | Turn on on-chain prize sending |
| `TREASURY_SECRET_KEY` | – | Treasury hot wallet secret key (base58 or JSON array). **Never commit it.** |
| `PAYOUT_AUTO_APPROVE_MAX` | 2000 | Larger prizes need admin approval |
| `PAYOUT_DAILY_CAP` | 100000 | Max tokens sent per 24 h |
| `PAYOUT_MIN_SOL` | 0.01 | Pause payouts when the treasury's SOL is below this |
| `EXPLORER_TX_URL` | https://solscan.io/tx/ | Link prefix for transactions |
| `ICE_SERVERS` | Google STUN | JSON array of WebRTC ICE servers (add TURN). Only sent to logged-in players. |
| `PARTY_MAX` | 20 | Most people in one video room (2–20) |
| `BLOCKED_WORDS` | – | Comma-separated words masked in chat/posts |
| `DB_FILE` | data/playmate.db | SQLite file |
| `DEMO_LOGIN` | false | Wallet-free test login |

## Provably fair

Each player has a secret server seed (its SHA-256 hash is shown before play), a client seed they can change,
and a nonce. Result floats = `HMAC_SHA256(serverSeed, "clientSeed:nonce:round")`, 4 bytes per float.
Rotating seeds in the ⚖️ Fairness panel reveals the old server seed so any past result can be recomputed.
Rocket and Color Rush publish each round's hash before betting and reveals the seed after the crash.

## Layout

```
server/   index.js (API + realtime), auth.js (SIWS wallet sign-in), social.js (stories + streaks), media.js (image checks), preflight.js (launch checklist), dating.js, games.js, crash.js, colors.js, tournaments.js, payouts.js, fair.js, db.js, config.js
shared/   skill.js: 2048 + Math Sprint engines, used by browser and server
public/   index.html, styles.css, logo.svg, fonts/, app.js (login, chat, video), games.js, skillgames.js, main.js (pages), landing.js (guest website), discover.js (swipe & match), stories.js (stories + streaks), img/lp/ (photos)
test/     games, tournaments, payouts, dating, social (stories/streaks), security (sign-in, sessions, seeds, uploads)
docs/     layouts/ (phone + desktop screenshots), brand/ (logo + colours), research.md
```
