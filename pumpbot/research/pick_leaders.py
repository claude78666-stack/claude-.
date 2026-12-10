"""Pick which wallets to copy from their own results in the older hours, then test copying
only those on the newest hours (no peeking).

    python research/pick_leaders.py ~/pumpbot-data
"""
import itertools, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import research.strategies as S
from research import kol_holding as KH, kol_follow as KF
S.SIZE = 1.0

data = os.path.expanduser(sys.argv[1] if len(sys.argv) > 1 else "~/pumpbot-data")
names = {}
for line in open(os.path.join(os.path.dirname(__file__), "all_wallets.txt")):
    p = line.split()
    if len(p) == 2: names[p[1]] = p[0]
coins = S.load(data)
t0 = min(c["ts"][0] for c in coins.values() if c["ts"]); t1 = max(c["ts"][-1] for c in coins.values() if c["ts"])
cut = t0 + 0.65 * (t1 - t0)

def wallet_stats(lo, hi):
    st = {}
    for c in coins.values():
        per = {}
        for t, b, u, sol, *_ in c["trades"]:
            if u in names and lo <= t < hi:
                d = per.setdefault(u, [0.0, 0.0]); d[0 if b else 1] += sol
        for u, (i, o) in per.items():
            if o > 0 and i > 0:                     # round trips only
                s = st.setdefault(u, [0.0, 0, 0]); s[0] += o - i; s[1] += 1; s[2] += o > i
    return st

tr = wallet_stats(t0, cut)
for min_coins, min_net in ((3, 0.0), (5, 1.0), (3, 2.0), (8, 0.0)):
    L = {u for u, (net, n, w) in tr.items() if n >= min_coins and net >= min_net and w / n >= 0.5}
    print(f"\nleaders: >= {min_coins} coins, net >= {min_net} SOL, >= 50% wins in older hours -> {len(L)} wallets")
    if not L: continue
    for wait_s, tp, sl in itertools.product((0, 120), (0.5, 1.0), (0.25,)):
        if wait_s == 0:
            te = KF.run(KF.signals(coins, L, 1, 0.3, cut, t1 + 1), tp, sl, 1800, True); lab = "copy first buy"
        else:
            te = KH.run(KH.signals(coins, L, wait_s, 1, 0.3, cut, t1 + 1), tp, sl, 1800, True); lab = f"still holding {wait_s}s"
        print(f"  {lab:20} tp +{tp:.0%} sl -{sl:.0%}: newest hours {S.summary(te)}")
