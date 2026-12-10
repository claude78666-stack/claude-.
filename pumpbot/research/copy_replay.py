"""Replay the recordings through the live CopyEngine (the code the server runs).

Wallet profiles are learned only from what the engine has seen so far; no entries are allowed
in the first 65% of the hours (learning only), so all reported trades are on unseen hours.

    WALLETS=research/all_wallets.txt python research/copy_replay.py ~/pumpbot-data [key=value ...]
"""
import glob, logging, os, sys
from collections import Counter
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from pumpbot.broker import PaperBroker
from pumpbot.config import load_config
from pumpbot.copy_engine import CopyEngine, CopySettings, load_wallets
from pumpbot.feed import replay_events

logging.basicConfig(level=logging.WARNING)
data = os.path.expanduser(sys.argv[1] if len(sys.argv) > 1 else "~/pumpbot-data")
s = CopySettings()
for kv in sys.argv[2:]:
    k, v = kv.split("="); setattr(s, k, (v == 'True') if isinstance(getattr(s, k), bool) else type(getattr(s, k))(v))
files = sorted(glob.glob(os.path.join(data, "rec-*.jsonl.gz")))
cfg = load_config("config.toml")
cfg.paper.starting_balance_sol = 10.0
cfg.risk.position_size_sol = 1.0
cfg.risk.max_open_positions = 3
eng = CopyEngine(cfg, PaperBroker(cfg.paper), None, load_wallets(os.environ.get("WALLETS", "research/all_wallets.txt")), s)
eng.top_up_sol = 9.0
evs = 0
for f in files:
    for ev in replay_events(f):
        eng.on_event(ev); evs += 1
    if s.start_t == 0 and f == files[int(len(files) * 0.65) - 1]:
        s.start_t = eng.now          # learning stops gating here: entries allowed from now on
eng.shutdown()
ps = eng.closed
tot = sum(p.pnl_sol for p in ps); w = sum(p.pnl_sol > 0 for p in ps)
args = " ".join(sys.argv[2:]) or "defaults"
print(f"[{args}] unseen hours: {len(ps)} trades, {100*w/max(len(ps),1):.0f}% wins, {tot:+.2f} SOL, "
      f"avg {100*tot/max(sum(p.cost_sol for p in ps),1e-9):+.1f}% | signals {eng.signals}")
print("  exits:", Counter(str(p.exit_reasons).split(" (")[0].strip("['\"") for p in ps).most_common(5))
print("  skipped:", sorted(eng.rejects.items(), key=lambda x: -x[1])[:8])
