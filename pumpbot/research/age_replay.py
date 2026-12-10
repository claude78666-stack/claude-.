"""Replay the live engine with a minimum coin age and trade size: python research/age_replay.py AGE_S SIZE_SOL"""
import glob, logging, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
os.chdir(os.path.join(os.path.dirname(__file__), ".."))
from pumpbot.bags import value_bags
from pumpbot.broker import PaperBroker
from pumpbot.config import load_config
from pumpbot.engine import Engine
from pumpbot.feed import replay_events
logging.basicConfig(level=logging.ERROR)
files = sorted(glob.glob(os.path.expanduser("~/pumpbot-data/rec-*.jsonl.gz")))
k = int(len(files) * .65)
age, size = float(sys.argv[1]), float(sys.argv[2])
def run(fs):
    cfg = load_config("config.toml"); cfg.paper.starting_balance_sol = 10.0
    cfg.entry.min_age_s = age; cfg.risk.position_size_sol = size
    eng = Engine(cfg, PaperBroker(cfg.paper), None); eng.top_up_sol = 9.0
    for f in fs:
        for ev in replay_events(f): eng.on_event(ev)
    keep = dict(eng.tokens); eng.shutdown(); eng.tokens = keep
    bags = value_bags(eng.bags, eng)
    r = sum(p.pnl_sol for p in eng.closed); b = sum(x["value_sol"] for x in bags)
    w = sum(p.pnl_sol > 0 for p in eng.closed)
    return f"{len(eng.closed):3} trades {w:3} wins, sold {r:+6.2f} + bags {b:5.2f} = {r+b:+6.2f}"
print(f"min age {age:4.0f}s size {size} | older: {run(files[:k])} | newest: {run(files[k:])}", flush=True)
