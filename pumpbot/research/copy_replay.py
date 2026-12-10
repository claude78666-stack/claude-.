"""Replay the recordings through the live CopyEngine (same code the server runs) and print results.

    WALLETS=research/all_wallets.txt python research/copy_replay.py ~/pumpbot-data
"""
import glob, logging, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from pumpbot.broker import PaperBroker
from pumpbot.config import load_config
from pumpbot.copy_engine import CopyEngine, load_wallets
from pumpbot.feed import replay_events

logging.basicConfig(level=logging.WARNING)
data = os.path.expanduser(sys.argv[1] if len(sys.argv) > 1 else "~/pumpbot-data")
cfg = load_config("config.toml")
cfg.paper.starting_balance_sol = 10.0
cfg.risk.position_size_sol = 1.0
cfg.risk.max_open_positions = 3
leaders = load_wallets(os.environ.get("WALLETS", "research/all_wallets.txt"))
eng = CopyEngine(cfg, PaperBroker(cfg.paper), None, leaders)
eng.top_up_sol = 9.0
for f in sorted(glob.glob(os.path.join(data, "rec-*.jsonl.gz"))):
    for ev in replay_events(f):
        eng.on_event(ev)
eng.shutdown()
ps = sorted(eng.closed, key=lambda p: p.opened_t)
cut = int(len(ps) * 0.65)
for name, grp in (("all", ps), ("older 65%", ps[:cut]), ("newest 35%", ps[cut:])):
    if grp:
        w = sum(p.pnl_sol > 0 for p in grp); tot = sum(p.pnl_sol for p in grp)
        print(f"{name:11} {len(grp):4} trades, {100*w/len(grp):.0f}% wins, {tot:+.2f} SOL, avg {100*tot/sum(p.cost_sol for p in grp):+.1f}%")
from collections import Counter
print("exit reasons:", Counter(p.exit_reasons.split(' (')[0] if isinstance(p.exit_reasons, str) else str(p.exit_reasons)[:30] for p in ps).most_common(6))
print(f"balance {eng.broker.balance:.2f} SOL, deposits {eng.deposited:.0f}")
