# pumpbot: pump.fun paper-trading bot

A bot that watches every new pump.fun coin live, runs it through four filters,
and **paper trades** the ones that pass: simulated buys and sells on the real
bonding curve, with realistic fees, latency and slippage.

**It never holds a wallet, a key, or sends a transaction.** Prove a strategy here first.

## Quick start

```bash
cd pumpbot
pip install -r requirements.txt          # just `websockets`; Python 3.11+

python -m pumpbot run --record data/session.jsonl.gz   # live paper trading (Ctrl+C to stop)
python -m pumpbot report                                # trades from the last run
python -m pumpbot replay data/session.jsonl.gz          # re-run recorded data (backtest)
python -m pumpbot -c config.toml replay data/session.jsonl.gz   # same data, your settings
python -m pumpbot tune data/*.jsonl.gz -g grid.example.toml   # try many settings
python -m pytest -q                                     # tests
```

Copy `config.example.toml` to `config.toml` to change settings (it's git-ignored).

## Data source

Free: a Solana RPC `logsSubscribe` on the pump.fun program, decoded from the
program's own trade, create and complete events. The default public endpoint
works but disconnects every minute or two. The bot reconnects, but trades in
the gap are missed. For anything serious, put a paid RPC websocket URL
(Helius, Triton, QuickNode...) in `config.toml`.

(PumpPortal's per-coin trade stream now needs an API key funded with 0.02 SOL,
so it isn't used.)

## How it decides

Each new coin is watched from launch for up to `max_age_s` (5 min). On every
trade it's checked, in order:

| # | Filter  | Rejects when (defaults) |
|---|---------|------------------|
| 1 | Rug     | dev has sold anything; dev holds > 10%; creator launched > 2 coins this session; curve > 70% done |
| 2 | Bundle  | wallets that bought within 1 slot of the launch hold > 20% |
| 3 | Holders | top 10 non-dev wallets > 35%; any one > 8%; fewer than 15 unique buyers; (optional) not enough wallets from `smart_wallets.txt` |
| 4 | Heat    | younger than 20s; mcap outside 32–150 SOL; < 3 SOL volume in last 30s; volume not 2x the previous 30s; buys < 1.5x sells |

Pass all four → a buy is placed and fills **1.5s later** at whatever the
price is then (you can't be first; snipers are faster).

Exits, checked on every trade and every second:
- dev sells any tokens → sell everything
- stop loss −20%
- take profit: 25% at +30%, 25% at +100%, 25% at +250%
- trailing stop: once up 30%, sell all on a 25% drop from the peak
- max hold 20 min; no trades for 2 min → sell
- curve completes (migrates) → settled at the last curve price

Returns are measured as what you'd actually get selling now, after the 1.25%
fee, slippage and priority fee.

Risk: 0.05 SOL per trade, max 3 open, new entries stop after 0.25 SOL realized
loss in a UTC day.

## Files

```
pumpbot/events.py    decode pump.fun on-chain events
pumpbot/feed.py      live websocket feed (auto-reconnect), recorder, replay reader
pumpbot/curve.py     bonding-curve math
pumpbot/tracker.py   per-coin state: holders, dev, bundle, volume windows
pumpbot/strategy.py  entry filters and exit rules
pumpbot/broker.py    paper broker (simulated fills)
pumpbot/engine.py    ties it together; same code for live and replay
pumpbot/journal.py   SQLite record of every paper trade (data/paper.db)
```

## Tuning

`tune` replays recordings with every combination of the settings listed in a
grid file (see `grid.example.toml`; keys are `section.setting`). Each file is
cut into `--split` slices ("folds") by launch time, and every combination is
scored on each slice separately:

| column   | meaning |
|----------|---------|
| folds+   | how many slices made money. The most important number. |
| worst    | PnL of the worst slice |
| w/o best | total PnL minus the single best trade. Negative = one lucky coin, not an edge |
| maxDD    | biggest drop from a peak, in SOL |

The first row is your current config, for comparison. Sort with
`--sort robust|pnl|no-luck`.

Testing many settings on the same data will always turn up something that
looks good by chance. Trust a setting only if it wins on most folds, stays
positive without its best trade, and keeps working on **new** recordings
it wasn't tuned on.

## Run it 24/7 for free on Hugging Face Spaces

`Dockerfile` runs `python -m pumpbot serve` on a free CPU Space (2 vCPU, 16 GB,
no card needed). Space files: the `pumpbot/` package, `requirements.txt`,
`Dockerfile`, and `deploy/space-README.md` uploaded as the Space's `README.md`.
Space secrets:

- `PUMPBOT_TOKEN`: password for the status page
- `HF_TOKEN` (write token) + `HF_DATASET` (e.g. `yourname/pumpbot-data`): hourly
  backup of recordings and the trade journal to a private dataset. Without it,
  data is lost whenever the Space restarts.

Free Spaces sleep after 48 hours with no visitors. A free uptime monitor
(e.g. UptimeRobot) pinging `https://<space>.hf.space/health` every 30 minutes
keeps it awake.

## Run it 24/7 on Render (paid)

`python -m pumpbot serve` runs paper trading nonstop, records every day to
`rec-YYYY-MM-DD.jsonl.gz` (deleting the oldest past `MAX_DATA_GB`), and serves
a status page with download links, protected by `PUMPBOT_TOKEN`.

The repo's `render.yaml` defines it as the `pumpbot-paper` service:

1. Render dashboard → **New → Blueprint** → pick this repo and branch.
   If you already have a Blueprint for this repo, Render adds the new service
   on its next sync of that branch.
2. Leave `RPC_WS_URL` blank (public endpoint) or paste a paid RPC websocket URL.
3. Apply. It costs about $9.50/month: Starter instance $7 + 10 GB disk $2.50.
   Free services sleep and have no disk, so they can't do this.
4. When it's live, open the service → **Environment** → copy `PUMPBOT_TOKEN`,
   then visit `https://<your-service>.onrender.com/?token=<PUMPBOT_TOKEN>`.

A redeploy or restart starts a fresh paper balance. Recordings and the trade
journal (`paper.db`, see `report --all`) are on the disk and survive.

## Honest limits

- Paper fills assume your order doesn't move other traders. In reality it can.
- Holder balances come from trades seen since launch. Transfers between wallets
  aren't seen, so a dev can hide supply in other wallets.
- Missed trades during reconnects make holder and volume numbers slightly off.
- A short session proves nothing. Run for days, across different market moods,
  before you believe any result. Then stay suspicious.

## Before going live (not built, on purpose)

Only if paper results stay positive over weeks: a separate wallet with
$20–50, the key loaded from outside git, hard loss limits, and a kill switch.
That's a separate step to do deliberately, not a config flag.
