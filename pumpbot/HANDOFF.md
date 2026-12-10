# Pumpbot handoff

Read this first if you are a new Claude session continuing the pump.fun bot work.

## What this is
A **paper-trading** bot for new pump.fun coins on Solana. It is simulation only: there is no wallet, no keys and no real orders. Keep it that way unless the user explicitly asks otherwise, and even then warn them.

- It reads every pump.fun trade from the free Solana RPC (`logsSubscribe`) and judges each new coin with four filters: rug, bundle, holders and heat. It buys with paper SOL and exits by stop-loss, a take-profit ladder, a trailing stop, max hold, a stale timer, or when the dev sells.
- Code is in `pumpbot/`. Commands are `run`, `replay`, `report`, `tune`, `serve` and `optimize`. Tests are in `tests/` (14 pass).
- The branch with the latest code is `claude/busy-davinci-0rym9a` (user-approved "main") in `claude78666-stack/claude-.`.

## Where it runs
It runs on the user's Mac mini as the launchd agent `com.pumpbot.paper`.

- Plist: `~/Library/LaunchAgents/com.pumpbot.paper.plist`. Its env sets PORT=8787, DATA_DIR=~/pumpbot-data and MAX_DATA_GB=1.5. Its command is `python -m pumpbot -c <abs>/config.toml --log "" serve`.
- Code is in `~/pumpbot-run/pumpbot`, with a venv in `.venv`. Settings are in `config.toml`, and the `optimize` command rewrites them.
- Data is in `~/pumpbot-data`:
  - hourly recordings `rec-YYYY-MM-DD_HH.jsonl.gz` (the 01 and 06 UTC files from 2026-12-09 are damaged but readable);
  - `paper.db`, **the wallet: never delete or replace it**;
  - `bot.log`, `TOKEN`, `optimize_log.jsonl`.
- Status page: `curl "localhost:8787/?token=$(cat ~/pumpbot-data/TOKEN)"`. Health: `localhost:8787/health`.
- Restart with `launchctl kickstart -k gui/$(id -u)/com.pumpbot.paper`. It sells open positions at the current price on stop, so restarts are safe.

## Rules the user set
- **The balance never resets**, just like real money. Cash is saved after every fill. Positions left open by a crash are written off at 0.
- **Add 1 SOL only when the money is empty**: nothing open and cash under about 0.15 SOL. Every top-up is recorded.
- The user wants it **trading** (`risk.trading_enabled = true`). The optimizer runs with `--no-pause`.
- The user won't add a card, so hosting must be free. Render and HF Spaces were dropped for that reason.
- On the Mac: no sound, nothing shown on screen, don't delete files without asking, and don't expose the status page publicly.

## Ongoing
**Stopped 2026-12-09 at the user's request.** The Mac session started from Clippers now owns the bot, and nothing runs the optimizer on a schedule anymore.

Previously: a scheduled 6-hour check (`trig_01Qs1ghh1tWszJkn1u2hjpnb`, cron `26 */6 * * *` UTC) posts into the Mac "Clippers" session. It reports health, balance and top-ups. It also runs:

`optimize ~/pumpbot-data --apply --no-pause --workers 2`

That command only adopts settings that beat the current ones on the newest 24h, which the optimizer never trained on. It needs 48 finished hourly files. The first run happens around Dec 11.

## Results so far (2026-12-09 ~20:30 UTC)
- Balance: 0.7299 SOL of the 1 SOL put in (−27%), over ~31 live trades. No top-ups yet.
- Training on 14h of data: none of 64 settings combinations was profitable.
  - Current settings, newest 4h: 31 trades, 10% wins, −0.34 SOL.
- **Conclusion:** this early-momentum sniping strategy doesn't have an edge, and tuning its parameters won't fix that.

## Proposed next step (waiting for the user's yes)
Build and test new strategy ideas on the Mac's recordings. Each must pass the same unseen-day test before it trades.
1. **Buy later:** only coins that have survived 15–30+ minutes and are near bonding-curve completion (migration).
2. **Buy after a dip:** wait for a pullback and recovery on a strong coin instead of buying as it climbs.
3. **Copy wallets:** follow wallets with a long profitable record. `smart_wallets.txt` is supported but empty; a list can be built from the recordings.

If none of them holds up on unseen data, tell the user plainly that it isn't profitable.

## Update 2026-12-09 ~21:30 UTC: new strategy ideas tested — none holds up
`research/strategies.py` replays all recordings (19.9 h, 26,855 coins) with the live
broker's costs (1.25% fee, 1% slippage each fill, 0.0005 SOL per tx, 1.5 s latency,
15% haircut if a coin migrates while held). Best settings are picked on the older
13.9 h, then tested on the newest 6 h. Output: `research/run1.txt`.

| idea | train | unseen 6 h |
|---|---|---|
| 1. buy later (15+ min old, 50–80% to migration) | 36 trades, +0.118 SOL | 34 trades, 38% wins, **−0.172 SOL** |
| 2. buy after a dip | 551 trades, −0.630 SOL | 404 trades, 25% wins, **−2.818 SOL** |
| 3. copy top wallets | 58 trades, −0.475 SOL | 263 trades, 22% wins, **−1.054 SOL** |

A round trip costs about 6.5% before any price move, and none of these beat that.
Nothing was changed on the live bot. Told the user plainly it isn't profitable.
The Mac's disk had only ~1.2 GB free (bot data is 314 MB; something else fills it).

## Notes from the Clippers session
- The running bot uses code from 5277f4f. To update: `git fetch --depth 20 origin claude/busy-davinci-0rym9a`, then `git reset --hard <commit>` (config.toml is untracked, so it survives).
- Every new bot commit was scanned before use: `git archive <commit> pumpbot | tar -x -C <scratch>`, then `source ~/tools/SkillSpector/.venv/bin/activate; skillspector scan <scratch>/pumpbot --no-llm` (scores so far: 16/100). Tests: `.venv/bin/python -m pytest -q`.
- After a plist change: bootout, then bootstrap. Bootstrap can fail with "5: Input/output error" right after a bootout, so retry it every 2 s.

## Update: six more ideas tested (`research/strategies2.py`, output `research/run2.txt`) — none holds up
Unseen newest 6 h: first buyer at launch −103.8 SOL (10,529 trades); volume breakout −4.24; big-sell bounce −1.54;
ride into migration −2.20; proven creators −4.15 (was +1.41 on training, then fell apart); slower momentum −0.15 (69 trades).
Nothing was changed on the live bot.

## Update: feed switched to Helius (free plan), with automatic fallback
- The user signed up for Helius. The WebSocket URL, which includes the API key, is in `config.toml` (git-ignored, chmod 600) as `rpc_ws_url`. Never print it or commit it.
- In a 40-second side-by-side test, Helius got trades a median 0.11 s earlier than the public server and caught about 1–2% more of them.
- **Free credits will run out in about a day.** It streams about 0.7 MB/s, and Helius charges 2 credits per 0.1 MB, against 1M credits a month. When Helius starts refusing, `feed.live_events` switches to `fallback_ws_urls` (the public server) after 3 failures in a row, then tries Helius again every 30 minutes (`fallback_retry_s`).
- Feed URLs are now stored without their query string (`config.public_dict`), so the key never reaches `paper.db` or the logs.
- The scan scored 16/100. Delete `__pycache__` before scanning: compiled files push the score to 100.

## Update 2026-12-10: this "pump bot" session owns the bot; live settings changed by the user
- The HANDOFF side session was archived at the user's request. The Desktop/work "pump bot" session runs the bot now.
- **Paper wallet raised to 10 SOL** (user request): `account.deposits` += 9.2701, cash = 10.0 (backup taken first). Trades are **1 SOL each** (`risk.position_size_sol = 1.0`), `daily_loss_limit_sol = 2.5`.
- **Heat filter loosened** so it trades (user request): `window_s = 60`, `min_volume_growth = 0`, `min_window_volume_sol = 1`, `min_buy_sell_ratio = 1.2`. Backtest on 11 h: 54 looser variants all lose about 0.5 SOL per 0.05 SOL-size run (86 → ~100 trades). The holders filter is the real bottleneck (6 of 842 coins pass it).
- `TOP_UP_SOL` (plist env, default 1) still adds 1 SOL when cash can't cover a trade.

## Update 2026-12-10: lasting coins vs pump-and-dump (`research/longterm.py`)
Every coin that migrated in the recordings (294), priced afterwards on PumpSwap with free DexScreener + GeckoTerminal 5-min candles (cached in `research/cache/`, git-ignored). Buy 5 min after migration, 2% cost per side.

| hold | coins | median price after | still >= entry | below half |
|---|---|---|---|---|
| 1 h | 264 | 0.66x | 12% | 41% |
| 6 h | 174 | 0.44x | 4% | 55% |

A logistic model on 16 curve-phase features (holders, top-10 share, dev selling, late buy/sell, sniping, churn...) picked on the older 65% looked good on training (+0.34 SOL) and lost on the unseen newest 35%: 6 h hold 4 trades 0% wins; 1 h hold 17 trades, 6% wins, −16% per trade. Lasting coins are rare (about 1 in 25 at 6 h) and nothing seen before migration predicts them. 24 h data needs another day of recordings to age.

## Update 2026-12-10 (later): never stop, refill to 10, mistakes and fixes
- **User rules:** never stop the bot (`daily_loss_limit_sol = 1000000`). When it falls to about 1 SOL, review the mistakes and refill to 10 SOL. Plist env `TOP_UP_SOL=9` adds 9 SOL once cash < 1.1 SOL with nothing open.
- **Mistakes in the first 40 trades** (−2.54 SOL, 5 wins): about two thirds never went above entry (bought the top after insiders), 15 exits on dev selling (−8% to −39%), −20% stops filled at −28% on average (worst −75%) because 1 SOL moves a 35–40 SOL curve a lot, winners capped at +12% to +43%.
- **Research:** profit on pump.fun goes mostly to deployer-funded first-block snipers (Pine Analytics: 87% of their snipes win; they sell within 5 min), wash loops and handed-over tokens (Bitquery: only 26% of $100K+ wins was real trading). Copy-trading leaderboards can't be replicated.
- **Fix applied (backtest on 1 SOL size, 10 SOL wallet):** `min_mcap_sol = 60`, `max_age_s = 1800`, `stop_loss_pct = 35`. Old 13 h: −12.7 → −1.5 SOL; unseen newest 5 h: −8.3 → −2.2 SOL. Still negative. Dev-hold 0%, bundle ≤5% and buy-after-5-min didn't help.
- **Following influencers (`research/kol_follow.py`, 87 kolscan wallets in `research/kol_wallets.txt`):** unseen 7.9 h at 1 SOL: 1 KOL bought −12.1%/trade (268 trades), 2 KOLs −12.6% (76), 3 KOLs −9.9% (24). Loses.
- User-named traders: Gake's public kolscan wallet (DNfuF1…) made no curve trades in the recordings; @0xsolomon and @shroom_daddy have no public wallet on kolscan or their X profiles. X search for shilled pump.fun links returned almost nothing usable.

## Update 2026-12-10: a trader's manual workflow, tested
A good trader's checklist (TG/Discord chats, early trackers, BullX/DexScreener overnight movers and migrations, tracked wallets' unsold coins, X narratives) was turned into two testable signals. Neither holds up:
- **Influencers still holding after a wait** (`research/kol_holding.py`): buy when 1–2 KOLs bought and sold none 2–15 min later. Best training setting: 13 trades, −11.6%/trade; unseen: 3 trades. No edge.
- **Migrated survivors with volume, bought on a pullback** (`research/survivors.py`, social links from DexScreener in `research/cache/socials.json`; only 30 of 294 migrated coins had any): best training settings +15% to +26%/trade on 8–9 trades, unseen newest coins −24% to −56%/trade, 0 wins. Overfit.
- Chat steps ("ask in chat if people know anything") are not automated: that would post as the user.

## Update 2026-12-10: user's 96-wallet tracker list (`research/tracked_wallets.txt`, `research/tracked_check.py`)
- Only 14 of 96 traded on the pump.fun curve in 22.8 h of recordings; the rest trade after migration (not recorded). Bean main/side and Booze are in the list (no Solomon/Shroom Daddy labels).
- Curve net (unsold tokens counted as zero): omar +7.1, cupsey2 +0.5, yenni +0.1, booze −0.4, bean_main −3.2, bean_side −2.6; heavy traders otta −43.8, west −49.6, bandit −16.1, chester −11.9 SOL.
- Copying: Bean + Booze gave too few signals to test. Whole list, "1 tracked wallet still holding 120 s after buying, tp +50%, sl −25%, sell when they sell": train 16 trades +3.5%/trade, unseen 11 trades +8.6%/trade. The first idea positive on both halves, but 27 trades is too few to trust; needs more recorded hours.

## Update 2026-12-10: pump.fun callout earners, all wallet lists, copy engine
- pump.fun Leaderboard > Rewards: $1.02M of callout rewards paid in 24 h; two boosts, "Selective caller" ($410K) and "High market cap" ($201K, the Diamond algorithm; the old one is called Degen). Top 50 earners in `research/callout_wallets.txt` (cupsey, mickeymantled, HarryPaulDavies, fay_nrgz, Quantology, ...).
- `research/all_wallets.txt` = user's tracker list + callout earners + kolscan KOLs (224 wallets, 107 traded on the curve in 22.9 h).
- Solomon = "NPC" in the user's list. NPC and npc_side3 appear in many pump.fun transactions but never as the signer: they receive SOL inside other people's pump.fun trades (fee or payout style), so no own curve trades to copy. The other two NPC wallets are idle since Jul/Oct.
- `pumpbot/copy_engine.py`: a CopyEngine (subclass of Engine) that buys when a tracked wallet still holds 120 s after buying and sells on tp/sl/max hold or when that wallet sells. Replayed through the real engine on all recordings with all 224 wallets: 188 trades, −7.4%/trade (older −7.5%, newest −7.1%). Not wired into the server.
- `research/pick_leaders.py`: choose wallets that were profitable in the older hours, copy only them on the newest hours: −13% to −29% per trade in every variant. Their wins come from ~10 s holds we can't match with 1.5 s latency and 1 SOL size. The earlier +8.6% (27 trades) was luck.

## Update 2026-12-10: wallet tracker live (second paper wallet)
- `pumpbot/copy_engine.py` rewritten: the moment a tracked wallet buys >= 0.3 SOL -> SIGNAL log line -> DD checks (dev sold / dev holding, bundle, top-10 and single-holder share excluding tracked wallets, mcap 28-400 SOL, curve progress) + the wallet's own record (>= 3 round trips seen, >= 50% wins, median hold >= 8 s) -> potential score (win rate, avg SOL per round trip, other tracked wallets in, buy size) -> buy 1 SOL. Exit at 60% of that wallet's median hold ("sell before they sell"), or when it sells, tp +60%, sl -25%, 30 min max.
- Profiles: `~/pumpbot-data/wallet_profile.json` (seeded by `research/wallet_profile.py`: 84 wallets, 20 pass), updated live, saved every 5 min.
- Server: runs only when plist env `COPY_WALLETS` is set (now `~/pumpbot-data/tracked_wallets.txt` = research/all_wallets.txt, 224 wallets). Separate wallet `~/pumpbot-data/paper_copy.db`, 10 SOL, same TOP_UP_SOL refill; errors in it never touch the main bot. Log lines: SIGNAL / COPY STATUS (logger pumpbot.copy).
- Backtest through the real engine (`research/copy_replay.py`, profiles learned on the older 65%, trades only on the newest 35%): with dev-sold coins skipped (live default) 6 trades −9.6%/trade; allowing them 100 trades −11.3%/trade. Expect losses; it is paper.
- Ansem: reported wallets GV6UU… and AVAZv… are idle (other people send to them; 0–1 self-signed of last 120 txs). No side wallet is publicly attributed. Solomon = NPC (see above).
- Trojan web terminal (trojan.com/terminal) needs a login (wallet/Google/passkey); its Telegram groups list was not read.

## Update 2026-12-10: moon bags (user: "leave a moon bag, never sell it")
- `exit.moon_bag_pct = 10` in config.toml. Once a take profit has filled (house money), the last 10% of the original tokens is never sold: any later exit (trailing stop, stale, max hold, dev selling, migration) sells down to the bag, then the trade is closed with the bag kept (`Position.bag_tokens`, BAG log line, `bags` table in paper.db). A stop loss before any take profit still sells everything. Copy wallet has no bags.
- Realized P&L counts the bag's cost but not its value; bags are valued every 10 min (curve price while on the curve, DexScreener priceNative after migration; `pumpbot/bags.py`), logged as a BAGS line.
- Backtest (`research/moonbag_replay.py`, live config, all 23 h, bags valued at today's real prices): no bag −7.14 SOL; 10% bag −12.34 realized + 34 bags worth 23.64 = +11.30; 20% +31.13; 30% +49.32. Almost all from one coin, TWO (7jHGjf…pump, $848K mcap, $75K liquidity): its 10% bag is worth 21.2 SOL. Without TWO, bags cost ~2.7 SOL per 10% over the day. One runner in ~34 bags pays for them.

## Update 2026-12-10: full data scan (22 h, 4,459 coins that reached 60 SOL mcap)
- `research/feature_scan.py`: buying every coin the moment it reaches 60 SOL loses on average (−11.5% older hours, −16.4% newest). The hottest coins lose most, in both windows: high 60 s volume, many buyers, a single big buy, top-10 concentration. Calm coins lose about half as much. Nothing tested wins on its own.
- `research/size_exit_scan.py`: 0.1–0.3 SOL trades lose ~2 points less than 1 SOL (price impact); quicker exits (+15–30% / −10–15%) lose least. No exit setting is profitable alone.
- `research/heat_replay.py` (live engine, moon bags): new caps `entry.max_window_volume_sol = 15` and `entry.max_single_buy_sol = 5` (new code in strategy.py / tracker.py). Older hours +12.93 → +15.21 SOL, newest −7.73 → −2.98 SOL. Live since 07:4x IST.
- The real edge in this data is the moon bag on the rare runner (TWO), not trade selection.

## Refill review (2026-12-10, 20:33 top-up)
- 29 trades since 06:40: -7.09 SOL sold. 11 stop losses (-5.72) and 5 dev-selling exits (-1.81) did the damage;
  most of them never went green and were bought under 120 s after launch. Moon bags: 10 bags, cost 1.0, worth ~1.6-1.8 SOL.
- Replay (research/age_replay.py), 1 SOL size, bags included:
  min age 20 s: older +53.74 / newest -5.02 | 60 s: +55.37 / -4.26 | 120 s: +55.84 / -2.45 | 180 s: +57.89 / -2.19
- Applied `min_age_s = 120` in config.toml. 0.3 SOL size loses ~3x less in SOL but bags shrink the same; not applied.

## Rule and volume check (2026-12-11)
Replays on 40 hourly recordings (older 65% | newest 35%, bags counted). Live rules: +36.24 | -2.21 SOL.
- Coin heat rules (min 60 s volume 3/5/8 SOL, buy/sell ratio 2, 30 buyers) never beat live.
- min_volume_growth 1.5: +29.95 | -0.70 (loses less lately, earns less before; not applied).
- Market-wide volume: pump.fun traded 18k-58k SOL/hour. Live trades in quiet hours (<25k): 14 trades, 0 wins.
  New option risk.min_market_volume_sol (off). At 25k+ it skips the hour that made the ~40 SOL moon bag,
  so older drops from +36 to -4.5. At 20k it is neutral. Left off.
- Sold PnL is negative under every rule; all profit comes from rare moon bags, so don't add filters that skip quiet hours.
- News: pump.fun 1% Block0 fee since 4 Dec (we buy at 120 s, not affected); spot volume fell ~21% on 5 Dec.
