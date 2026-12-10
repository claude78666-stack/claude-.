"""Replay all recordings through the live engine with the live config and a given moon bag %,
then value every bag at today's real price (DexScreener after migration, else last curve price).

    python research/moonbag_replay.py ~/pumpbot-data 0 10 20 30
"""
import glob, logging, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from pumpbot.bags import value_bags
from pumpbot.broker import PaperBroker
from pumpbot.config import load_config
from pumpbot.engine import Engine
from pumpbot.feed import replay_events

logging.basicConfig(level=logging.WARNING)
data = os.path.expanduser(sys.argv[1])
files = sorted(glob.glob(os.path.join(data, "rec-*.jsonl.gz")))
for pct in map(float, sys.argv[2:]):
    cfg = load_config("config.toml")
    cfg.paper.starting_balance_sol = 10.0
    cfg.exit.moon_bag_pct = pct
    eng = Engine(cfg, PaperBroker(cfg.paper), None)
    eng.top_up_sol = 9.0
    for f in files:
        for ev in replay_events(f):
            eng.on_event(ev)
    tokens_kept = dict(eng.tokens)          # curve prices for bags still on the curve
    eng.shutdown()
    eng.tokens = tokens_kept
    bags = value_bags(eng.bags, eng)
    realized = sum(p.pnl_sol for p in eng.closed)
    bag_cost = sum(b["cost_sol"] for b in bags); bag_val = sum(b["value_sol"] for b in bags)
    top = sorted(bags, key=lambda b: -b["value_sol"])[:3]
    print(f"bag {pct:4.0f}%: {len(eng.closed)} trades, realized {realized:+.2f} SOL (bags' cost already in it), "
          f"{len(bags)} bags worth {bag_val:.2f} SOL today -> total {realized + bag_val:+.2f} SOL | "
          f"top: " + ", ".join(f"{b['symbol']} {b['value_sol']:.2f}" for b in top))
