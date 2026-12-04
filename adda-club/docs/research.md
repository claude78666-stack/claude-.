# Research: how similar sites work, and what Adda Club takes from them

Notes from looking at YONO-style apps, Stake.us, and the crypto casinos that have their own token
(Shuffle and Rollbit). Also covers India's 2025 online gaming law, because most YONO players are in India.
This is product research, not legal advice.

## 1. YONO games

"YONO" is not one company. It is a family of look-alike Android apps (YONO Rummy, YONO Teen Patti, YONO 777,
YONO Slots, YONO Arcade and many more). They are mostly shared as APK downloads from websites and Telegram rather
than through app stores. Players deposit rupees, play, and withdraw. The apps grow through referral commissions and
"invite and earn" bonuses.

**Games they offer** (taken from public game lists), and what Adda Club has today:

| YONO game | In Adda Club |
|---|---|
| Teen Patti | ✅ Teen Patti (vs dealer) |
| Andar Bahar | ✅ |
| Dragon Tiger | ✅ |
| 7 Up 7 Down | ✅ |
| Crash / Aviator style | ✅ Rocket (shared live round) |
| Color prediction (Wingo style) | ✅ Color Rush (shared 30-second rounds) |
| Jhandi Munda | ✅ |
| Roulette, Blackjack, Hi-Lo | ✅ |
| Slots, Lucky wheel | ✅ |
| Mines, Plinko, Dice, Limbo, Keno, Coin flip | ✅ |
| Horse / car racing | ✅ Lucky Racers |
| Rummy, Ludo, Carrom, Poker (player vs player) | ⏳ Not yet. These need real multiplayer tables. Next milestone. |
| Fantasy cricket | ❌ Not planned |

**What we copied:** the game mix, the short fast rounds, bright big buttons, and a phone-first layout with a
bottom tab bar.

**What we did not copy:** real-money deposits on chance games. In India these apps now fall under the 2025 ban
described in section 5.

Sources: [zigya: all YONO games list](https://www.zigya.com/blog/all-yono-games-list/),
[zigya: complete list](https://www.zigya.com/blog/all-yono-games-complete-list-android),
[yonostore: YONO game types](https://yonostore.pages.dev/blog/yono-app-game-types)

## 2. Stake.us: sweepstakes with two currencies

- **Gold Coins:** free to get, for fun only, never redeemable.
- **Stake Cash:** given away free (daily bonus, mail-in requests) and also included as a "bonus" when people buy Gold
  Coins. Stake Cash winnings can be redeemed for crypto.
- The legal argument is "no purchase necessary". Several US states have still banned or challenged this model, and
  Stake.us has left some states.

**Lesson for us:** a "free" currency that ends up in a paid bundle is the part regulators attack.
Adda Club chips can never be bought, and there is no paid bundle.

Sources: [Action Network: how Stake.us works](https://www.actionnetwork.com/sweepstakes-casinos/stake-us/how-it-works),
[Action Network: legal states and regulation](https://www.actionnetwork.com/news/is-stake-us-casino-legit-safe-stake-us-legal-states-sweepstakes-casino-regulation-in-2026),
[Legal Sports Report](https://www.legalsportsreport.com/sweepstakes-casinos/stake-us/)

## 3. Shuffle ($SHFL): a casino with its own token

- Shuffle is a licensed crypto casino. It launched SHFL as its own token.
- It uses part of the casino's revenue to buy SHFL on the market and burn it.
- People who stake SHFL get entries into a weekly lottery that is paid from that revenue.
- The token gives holders a reason to keep it, but its value depends on a licensed casino earning revenue in the
  first place.

Source: [coinranking: Shuffle's token economy](https://coinranking.com/blog/shuffle-self-sustaining-token-economy-crypto-casino/)

## 4. Rollbit ($RLB)

- Rollbit runs a crypto casino and sportsbook.
- Since 2023 it has spent a share of that revenue every day buying RLB and burning it.
- The announcement moved the price a lot, which shows how tightly the token is tied to the gambling revenue.

Sources: [CoinDesk](https://coindesk.com/markets/2023/08/09/rollbits-rlb-token-rockets-60-as-crypto-casino-bets-on-daily-token-burn/),
[Benzinga](https://www.benzinga.com/markets/cryptocurrency/23/08/33662731/rollbit-to-buy-back-and-burn-rlb-tokens-daily-what-does-this-mean-for-the-price)

## 5. India: Promotion and Regulation of Online Gaming Act, 2025

- **Online money games are banned.** That means any game, whether skill or chance, where you pay or stake money
  hoping to win money or other stakes. Offering, advertising and processing payments for them are all banned.
- **E-sports and social games are allowed and promoted.** A social game must not involve a stake of any kind.
- **Crypto counts.** Paying in a token you can sell is still a stake, and a token prize can still count as winnings.

**What this means for Adda Club:**

- India is on the paid-tournament block list (`PAID_BLOCKED_COUNTRIES`).
- Free cups take no entry fee in any form, so they stay outside the "stake" definition.
- Do not require holding the token to enter a free cup. That could be argued to be a stake.

Sources: [India Code: the Act](https://www.indiacode.nic.in/bitstream/123456789/22148/1/a2025-32.pdf),
[PRS bill summary](https://prsindia.org/billtrack/the-promotion-and-regulation-of-online-gaming-bill-2025),
[Legal500: social gaming after the ban](https://www.legal500.com/developments/thought-leadership/indias-online-money-gaming-ban-how-social-gaming-gains-traction-but-doesnt-escape-regulation/),
[Drishti IAS summary](https://www.drishtiias.com/daily-updates/daily-news-analysis/promotion-and-regulation-of-online-gaming-act)

## 6. The model Adda Club uses

Players get token prizes without anyone betting the token:

| | Entry | Prize | Games |
|---|---|---|---|
| **Free $ADDA cups** (freerolls) | Free | $ADDA from the treasury, sent to the top 10 wallets | Any game, rotating |
| **Chip Sit & Go** | Free chips | Chips | Any game, 5 or 10 players |
| **Skill cups** | Chips, or $ADDA where `PAID_MODE` is on and the region is allowed | Chips / $ADDA | 2048, Math Sprint (skill only) |
| **Solo play** | Free chips | Chips | All 19 house games |

**Where the prize money comes from.** Fund the treasury from the pump.fun creator fees and a share of the token
supply you set aside at launch. That replaces Shuffle and Rollbit's "casino revenue" with marketing spend, so there
is no house edge on real money.

**Why people would hold the token:**

- holder badge;
- holder-only chat rooms and cosmetics;
- bigger free cups announced to the community.

None of these should be a condition for entering a prize cup.
