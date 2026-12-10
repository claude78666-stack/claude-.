"""Check a user-supplied wallet tracker list (research/tracked_wallets.txt) against our recordings.

1) Per wallet: pump.fun curve buys/sells, coins, SOL spent/received, realized PnL, median hold.
2) Copy tests at 1 SOL with our live delay/costs: "copy first buy" (kol_follow) and
   "buy if still holding after a wait" (kol_holding), for the whole list and for Bean + Booze.
   Settings picked on the older 65% of hours, reported on the newest 35%.

    python research/tracked_check.py ~/pumpbot-data
"""
from __future__ import annotations

import itertools
import os
import statistics
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import research.strategies as S  # noqa: E402
from research import kol_follow as KF, kol_holding as KH  # noqa: E402

S.SIZE = 1.0


def main():
    data_dir = os.path.expanduser(sys.argv[1] if len(sys.argv) > 1 else "~/pumpbot-data")
    names = {}
    for line in open(os.environ.get("WALLETS", os.path.join(os.path.dirname(__file__), "tracked_wallets.txt"))):
        if line.strip() and not line.startswith("#"):
            n, a = line.split()
            names[a] = n
    coins = S.load(data_dir)
    t0 = min(c["ts"][0] for c in coins.values() if c["ts"])
    t1 = max(c["ts"][-1] for c in coins.values() if c["ts"])
    cut = t0 + 0.65 * (t1 - t0)
    print(f"{len(names)} wallets | recordings {(t1 - t0) / 3600:.1f} h, {len(coins)} coins")

    st = {a: {"b": 0, "s": 0, "coins": set(), "in": 0.0, "out": 0.0, "hold": [], "rt": 0.0} for a in names}
    for c in coins.values():
        per = {}
        for t, is_buy, user, sol, v_sol, v_tok in c["trades"]:
            if user not in names:
                continue
            d = st[user]; p = per.setdefault(user, {"in": 0.0, "out": 0.0, "first": t, "last_sell": None})
            d["coins"].add(c.get("mint", id(c)))
            if is_buy:
                d["b"] += 1; d["in"] += sol; p["in"] += sol
            else:
                d["s"] += 1; d["out"] += sol; p["out"] += sol; p["last_sell"] = t
        for u, p in per.items():
            if p["last_sell"] is not None and p["in"] > 0:
                st[u]["hold"].append(p["last_sell"] - p["first"])
                st[u]["rt"] += p["out"] - p["in"]
    active = sorted((a for a in names if st[a]["b"] + st[a]["s"]), key=lambda a: -(st[a]["out"] - st[a]["in"]))
    print(f"\nactive on the pump.fun curve: {len(active)} of {len(names)}")
    print(f"{'wallet':16} {'buys':>5} {'sells':>5} {'coins':>5} {'SOL in':>8} {'SOL out':>8} {'net':>8} {'med hold':>9}")
    for a in active:
        d = st[a]
        mh = f"{statistics.median(d['hold']):.0f}s" if d["hold"] else "-"
        print(f"{names[a]:16} {d['b']:5} {d['s']:5} {len(d['coins']):5} {d['in']:8.2f} {d['out']:8.2f} "
              f"{d['out'] - d['in']:+8.2f} {mh:>9}")
    print("(net counts unsold tokens as zero, so wallets still holding look worse than they are)")

    groups = {"whole list": set(active),
              "Bean + Booze": {a for a in active if names[a].startswith(("bean", "booze"))},
              "callout earners": {a for a in active if names[a].startswith("call_")}}
    for gname, W in groups.items():
        if not W:
            print(f"\n{gname}: no curve trades in the recordings"); continue
        print(f"\n=== copy {gname} ({len(W)} active wallets) ===")
        best = []
        for k, min_sol, tp, sl, mh, mirror in itertools.product((1, 2), (0.3, 1.0), (0.3, 1.0, 3.0), (0.25, 0.4),
                                                                (300, 1800), (False, True)):
            tr = KF.run(KF.signals(coins, W, k, min_sol, t0, cut), tp, sl, mh, mirror)
            if len(tr) >= 5:
                best.append((sum(tr), ("first-buy", k, min_sol, tp, sl, mh, mirror)))
        for wait_s, k, min_sol, tp, sl, mh, mirror in itertools.product((120, 300), (1, 2), (0.3, 1.0), (0.5, 1.0),
                                                                        (0.25, 0.4), (1800,), (False, True)):
            tr = KH.run(KH.signals(coins, W, wait_s, k, min_sol, t0, cut), tp, sl, mh, mirror)
            if len(tr) >= 5:
                best.append((sum(tr), ("holding", wait_s, k, min_sol, tp, sl, mh, mirror)))
        best.sort(key=lambda x: -x[0])
        for tot, prm in best[:3]:
            if prm[0] == "first-buy":
                _, k, ms, tp, sl, mh, mi = prm
                tr = KF.run(KF.signals(coins, W, k, ms, t0, cut), tp, sl, mh, mi)
                te = KF.run(KF.signals(coins, W, k, ms, cut, t1 + 1), tp, sl, mh, mi)
                lab = f"copy {k} wallet(s)' first buy >={ms} SOL"
            else:
                _, ws, k, ms, tp, sl, mh, mi = prm
                tr = KH.run(KH.signals(coins, W, ws, k, ms, t0, cut), tp, sl, mh, mi)
                te = KH.run(KH.signals(coins, W, ws, k, ms, cut, t1 + 1), tp, sl, mh, mi)
                lab = f"{k} wallet(s) still holding after {ws}s"
            print(f"  {lab}, tp +{tp:.0%}, sl -{sl:.0%}, hold {mh}s, sell-with-them {mi}\n"
                  f"    train: {S.summary(tr)}\n    test:  {S.summary(te)}")
        if not best:
            print("  fewer than 5 signals in training hours")


if __name__ == "__main__":
    main()
