# Adda Club

A social games platform: Solana wallet login, Instagram-style feed, chat, video party rooms,
14 free-chip house games and paid-entry **skill** tournaments.

## Run it

```bash
cd adda-club
npm install
DEMO_LOGIN=true npm start        # http://localhost:3000
npm test                         # payout (RTP) simulation + game logic tests
```

`DEMO_LOGIN=true` adds a "Demo login" button so you can test without a wallet. **Turn it off in production.**

## What's in it

| Area | Features |
|---|---|
| Login | Phantom / Solflare / Backpack. User signs a free message; server verifies the signature. No keys or funds touch the server. |
| Holder badge | If `TOKEN_MINT` + `SOLANA_RPC_URL` are set, wallets holding ≥ `HOLDER_MIN` tokens get a "holder" badge. |
| Feed | Posts with photos, likes, comments, follow, "For you" / "Following", share a win (with its fairness proof), report, delete. |
| Chat | Global lobby, a room per game, tournament rooms, direct messages, big-win announcements, rate limit, word filter. |
| Party rooms | Video + voice for up to 6 friends (WebRTC). The call stays docked while everyone moves between games, and shows what each person is playing. |
| House games (free chips) | Rocket (shared live crash round), Teen Patti, Andar Bahar, Dragon Tiger, 7 Up 7 Down, Mines, Blackjack, Roulette, Plinko, Dice, Limbo, Coin Flip, Lucky Wheel, Slots. 96–99% RTP, all provably fair. |
| Skill tournaments | 2048 Speed Run and Math Sprint. Lobbies of 5 / 10 / 20, one timed attempt each, the server replays every run to check the score, top places split the pool, platform keeps `PLATFORM_FEE_PCT`. |
| Other | Daily free-chip bonus, leaderboards, profiles, admin reports/ban/stats, mobile layout. |

## The legal model built into the code

These rules are enforced by the server, not just written down:

1. **Chips are free and worthless.** They can't be bought with the token and can't be cashed out.
   All chance games (cards vs dealer, Rocket, slots, roulette…) use chips only.
   *Never add a way to buy chips or convert them to the token.* That would turn every chance game into gambling.
2. **Token entry fees exist only for skill games** (`SKILL_ONLY` in `server/tournaments.js`). Entry fee + prize + chance = gambling, so chance games can never be added there.
3. **Token tournaments are off** until `PAID_MODE=true`, and are blocked by region (`PAID_BLOCKED_COUNTRIES`, read from Cloudflare's `CF-IPCountry` / `cf-region-code` headers). The default list is a starting point. **Your lawyer decides the real list.**
4. The platform takes a fixed fee from tournament pools and never plays against users in token games.

Before switching `PAID_MODE` on you need: a lawyer's sign-off on skill-gaming rules where you operate, terms of service, age checks, KYC above set thresholds, and the deposit/withdrawal system below, audited.

## Not built yet (next milestones)

- **On-chain deposits and withdrawals of the token.** `token_balance` is an internal ledger only. Plan: an Anchor vault program that accepts only `TOKEN_MINT`, Helius webhooks to credit deposits, withdrawals signed by a Squads multisig with daily limits, most funds in cold storage, audit before launch.
- **Multiplayer card tables** (Teen Patti / Rummy / Poker between players, chips only) and Ludo.
- **TURN server** for video (`ICE_SERVERS`). Without one, roughly 10–20% of users on strict networks can't connect video. Use coturn, Twilio, or switch to LiveKit for larger rooms.
- Server-authoritative 2048 moves and bot detection for high-stakes tournaments (today the client knows the tile seed).
- Postgres + Redis instead of SQLite when you scale past one server.
- Push notifications, stories, image hosting on R2/S3 instead of data URLs.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | 3000 | |
| `APP_NAME` / `TOKEN_SYMBOL` | Adda Club / ADDA | Branding |
| `TOKEN_MINT` | – | Your pump.fun token's mint address |
| `SOLANA_RPC_URL` | – | RPC used for the holder badge (e.g. Helius) |
| `HOLDER_MIN` | 1 | Tokens needed for the badge |
| `ADMIN_WALLETS` | – | Comma-separated admin wallet addresses |
| `PAID_MODE` | false | Enables token tournaments (see above) |
| `PAID_BLOCKED_COUNTRIES` | IN, some US states, … | Regions where token tournaments are refused |
| `PLATFORM_FEE_PCT` | 10 | Cut of each tournament pool |
| `ICE_SERVERS` | Google STUN | JSON array of WebRTC ICE servers (add TURN) |
| `BLOCKED_WORDS` | – | Comma-separated words masked in chat/posts |
| `DB_FILE` | data/adda.db | SQLite file |
| `DEMO_LOGIN` | false | Wallet-free test login |

## Provably fair

Each player has a secret server seed (its SHA-256 hash is shown before play), a client seed they can change,
and a nonce. Result floats = `HMAC_SHA256(serverSeed, "clientSeed:nonce:round")`, 4 bytes per float.
Rotating seeds in the ⚖️ Fairness panel reveals the old server seed so any past result can be recomputed.
Rocket publishes each round's hash before betting and reveals the seed after the crash.

## Layout

```
server/   index.js (API + realtime), auth.js, games.js, crash.js, tournaments.js, fair.js, db.js, config.js
shared/   skill.js: 2048 + Math Sprint engines, used by browser and server
public/   index.html, styles.css, app.js (login, chat, video), games.js, skillgames.js, main.js (pages)
test/     games.test.js
```
