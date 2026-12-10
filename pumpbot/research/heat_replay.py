"""Replay the live engine (live config, moon bag on) on the older 65% and newest 35% of hours
with heat caps: max 60 s window volume and max single buy. Bags valued at the last curve price
or DexScreener now.   python research/heat_replay.py ~/pumpbot-data"""
import glob, logging, os, sys, itertools
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from pumpbot.bags import value_bags
from pumpbot.broker import PaperBroker
from pumpbot.config import load_config
from pumpbot.engine import Engine
from pumpbot.feed import replay_events
logging.basicConfig(level=logging.ERROR)
files = sorted(glob.glob(os.path.join(os.path.expanduser(sys.argv[1]), "rec-*.jsonl.gz")))
k = int(len(files) * .65)
def run(fs, vol, big):
    cfg = load_config("config.toml"); cfg.paper.starting_balance_sol = 10.0
    cfg.entry.max_window_volume_sol, cfg.entry.max_single_buy_sol = vol, big
    eng = Engine(cfg, PaperBroker(cfg.paper), None); eng.top_up_sol = 9.0
    for f in fs:
        for ev in replay_events(f): eng.on_event(ev)
    keep = dict(eng.tokens); eng.shutdown(); eng.tokens = keep
    bags = value_bags(eng.bags, eng)
    r = sum(p.pnl_sol for p in eng.closed); b = sum(x["value_sol"] for x in bags)
    w = sum(p.pnl_sol > 0 for p in eng.closed)
    return f"{len(eng.closed):3} trades {w:3} wins, sold {r:+6.2f} + bags {b:5.2f} = {r+b:+6.2f} SOL"
for vol, big in itertools.product((0, 35, 15, 9), (0, 5, 2)):
    print(f"max vol60 {vol or '-':>3} max buy {big or '-':>2} | older: {run(files[:k], vol, big)} | newest: {run(files[k:], vol, big)}", flush=True)
