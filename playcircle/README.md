# PlayCircle — social games web app (stage 1)

A web app where friends play card and board games together and chat.
**Coins are for play only:** they can't be withdrawn, sent, sold or exchanged for money.
"PlayCircle" is a placeholder name.

## What works in stage 1

- **Accounts:** sign up and log in with a username and password (18+ confirmation on sign-up).
  - Passwords are hashed with scrypt and a random salt per user.
  - Sessions use an HttpOnly, SameSite cookie.
  - Login attempts are throttled.
- **Profile:** display name, bio, games played and wins.
- **Coins:** 10,000 play coins on sign-up, plus 1,000 free coins once a day.
- **Friends:** search by username, send, accept or decline requests, and see who is online.
- **Chat:** real-time private messages between friends, with a "Join table" button when a friend sends an invite.
- **Lobby:** all 51 games from the design are listed. Teen Patti, Rummy and Ludo are playable; the rest are marked "Soon".
- **Live multiplayer tables:**
  - Create a table and invite friends, or fill empty seats with bots.
  - Each table has its own chat.
  - Players get a 30-second turn timer. If someone leaves mid-game, a bot finishes their hand.
  - The server deals, shuffles (with a cryptographically secure random-number generator), rolls the dice and checks every move, so players can't cheat from the browser.
- **Teen Patti:** boot, blind or seen, chaal, raise, pack and show, with a pot limit. All 6 hand rankings are supported, including A-K-Q and A-2-3 sequences. Bets use play coins.
- **Rummy:** 13-card points rummy with 2 decks, 2 printed jokers and a wild joker.
  - Cards are grouped into sets and sequences automatically, and a discard is suggested.
  - Drop (20 or 40 points); a wrong declaration costs 80 points.
  - A valid declaration needs a pure sequence and 2 sequences in total. No coins are at stake.
- **Ludo:** 2–4 players, safe squares, captures, extra turn on a 6, and three sixes lose the turn.

## Coming next

- **Stage 2:** timeline posts, stories, likes, comments, gifts and video calls.
- **Stage 3:** more games, coin packs, VIP and ads.
- **Stage 4:** creator payouts, free tournaments and referrals, after legal and tax review.

## Run it

Requires Node.js 22.5 or newer, which has SQLite built in.

```bash
cd playcircle
npm install
npm start          # http://localhost:3000
npm test           # game rules and API tests
```

Settings, all optional:

- `PORT`: the port to listen on. Default: 3000.
- `DB_FILE`: the SQLite file. Default: `data/playcircle.db`.
- `NODE_ENV=production`: adds the `Secure` flag to cookies. Use this behind HTTPS.

## Layout

```
server/
  index.js        HTTP API, security headers, Socket.io events
  auth.js         password hashing, sessions, login throttling
  db.js           SQLite schema
  tables.js       table seating, bots, turn timers, coin handling
  games/          teenpatti.js, rummy.js, ludo.js, cards.js, catalog.js
public/
  index.html, css/app.css
  js/app.js       screens and routing
  js/games.js     game table renderers
  js/lib.js       DOM helpers (all user text is inserted as text, never HTML)
test/             node:test suites
```

## Before a public launch

- Have a lawyer review the coin design, terms, privacy policy and community rules.
- Move from SQLite to PostgreSQL, and add Redis if you run more than one server.
- Use HTTPS, password reset by phone or email, report and block tools, and moderation for chat.
