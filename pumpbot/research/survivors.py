"""Workflow idea: "check migrations / what mooned, look for entries on coins with volume".

For each migrated coin (research/cache, built by longterm.py), wait `after_h` hours after migration.
Qualify if it is still trading actively (candles in the last hour) and its price is at least `min_mult`
times the migration price; optionally require social links (DexScreener info: X / website).
Entry: the first pullback of `pb` from its running high after that point. Exit: stop / take profit /
max hold. Costs: 2% per side (fee + slippage), 1 SOL size.
Settings picked on the older 65% of coins, reported on the newest 35%.

    python research/survivors.py
"""

from __future__ import annotations

import itertools
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from research import longterm as L  # noqa: E402

SIZE = 1.0
SIDE = 0.02
TX = 0.0005


def candles_after(rows, t):
    return [r for r in rows if r[0] >= t]


def simulate(rows, c, after_h, min_mult, pb, sl, tp, max_h):
    t_q = c["migrated"] + after_h * 3600
    px_q = L.price_at(rows, t_q, c["mig_price"])
    if px_q < min_mult * c["mig_price"]:
        return None
    recent = [r for r in rows if t_q - 3600 <= r[0] <= t_q]
    if len(recent) < 6:                  # fewer than 6 active 5-min candles in the last hour: not "with volume"
        return None
    high = px_q
    entry = t_entry = None
    for r in candles_after(rows, t_q):
        t, o, h, lo, cl = r[:5]
        if t - t_q > 6 * 3600:
            return None                   # no pullback within 6 h: skip
        if lo <= high * (1 - pb):
            entry, t_entry = min(o, high * (1 - pb)), t
            break
        high = max(high, h)
    if entry is None or entry <= 0:
        return None
    exit_px = None
    for r in rows:
        t, o, h, lo, cl = r[:5]
        if t <= t_entry:
            continue
        if t - t_entry > max_h * 3600:
            break
        if lo <= entry * (1 - sl):
            exit_px = min(o, entry * (1 - sl))
            break
        if h >= entry * (1 + tp):
            exit_px = entry * (1 + tp)
            break
    if exit_px is None:
        exit_px = L.price_at(rows, t_entry + max_h * 3600, entry)
    return SIZE * (exit_px / entry) * (1 - SIDE) ** 2 - SIZE - 2 * TX


def main():
    coins = sorted(json.load(open(L.COINS_JSON)), key=lambda c: c["migrated"])
    pools = json.load(open(L.POOLS_JSON))
    socials = json.load(open(os.path.join(L.CACHE, "socials.json")))
    data = []
    for c in coins:
        if not pools.get(c["mint"]):
            continue
        rows = L.path_after(c)
        if rows:
            data.append((c, rows))
    cut = int(len(data) * 0.65)
    train, test = data[:cut], data[cut:]
    print(f"migrated coins with candles: {len(data)} (train {len(train)}, test {len(test)})")

    def run(group, prm, need_social):
        out = []
        for c, rows in group:
            if need_social and not (socials.get(c["mint"], {}).get("socials")):
                continue
            p = simulate(rows, c, *prm)
            if p is not None:
                out.append(p)
        return out

    def summ(p):
        if not p:
            return "0 trades"
        w = sum(x > 0 for x in p)
        return f"{len(p)} trades, {100*w/len(p):.0f}% wins, {sum(p):+.2f} SOL, avg {100*sum(p)/len(p)/SIZE:+.1f}%"

    res = []
    grid = itertools.product((0.5, 1, 2), (0.5, 1.0, 1.5), (0.15, 0.3), (0.25, 0.4), (0.5, 1.0, 3.0), (2, 6),
                             (False, True))
    for *prm, need_social in grid:
        p = run(train, prm, need_social)
        if len(p) >= 6:
            res.append((sum(p), prm, need_social))
    res.sort(key=lambda x: -x[0])
    print("top 5 on training -> same settings on unseen newest coins:")
    for tot, prm, ns in res[:5]:
        after_h, min_mult, pb, sl, tp, mh = prm
        print(f"  {after_h} h after migration, price >= {min_mult}x migration, buy a {pb:.0%} pullback, "
              f"sl -{sl:.0%}, tp +{tp:.0%}, hold {mh} h, socials {ns}")
        print(f"    train: {summ(run(train, prm, ns))}\n    test:  {summ(run(test, prm, ns))}")


if __name__ == "__main__":
    main()
