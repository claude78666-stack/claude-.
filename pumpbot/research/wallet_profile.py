"""Build each tracked wallet's profile (hold time to first sell, SOL per round trip) from all
recordings, as the seed the live wallet tracker starts from.

    python research/wallet_profile.py ~/pumpbot-data research/all_wallets.txt
"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import research.strategies as S
from pumpbot.copy_engine import load_wallets

data = os.path.expanduser(sys.argv[1]); W = load_wallets(sys.argv[2])
prof = {}
for c in S.load(data).values():
    legs = {}
    for t, b, u, sol, *_ in c["trades"]:
        if u not in W:
            continue
        g = legs.setdefault(u, {"t": None, "in": 0.0, "out": 0.0, "hold": None})
        if b:
            g["t"] = g["t"] if g["t"] is not None else t; g["in"] += sol
        elif g["t"] is not None:
            g["out"] += sol
            if g["hold"] is None: g["hold"] = t - g["t"]
    for u, g in legs.items():
        if g["hold"] is not None and g["in"] > 0:
            p = prof.setdefault(u, {"holds": [], "pnls": []})
            p["holds"].append(round(g["hold"], 1)); p["pnls"].append(round(g["out"] - g["in"], 4))
json.dump(prof, open(os.path.join(data, "wallet_profile.json"), "w"))
good = [W[u] for u, p in prof.items() if len(p["pnls"]) >= 3 and sum(x > 0 for x in p["pnls"]) / len(p["pnls"]) >= 0.5]
print(f"profiles for {len(prof)} wallets; {len(good)} pass 3+ trades and 50%+ wins")
