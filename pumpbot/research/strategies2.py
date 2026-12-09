"""Second batch of strategy ideas, tested the same way as strategies.py.

Same costs and train/unseen split. Each idea's settings are picked on the older hours
only (needs 15+ training trades), then run once on the newest hours.

    python research/strategies2.py ~/pumpbot-data --test-hours 6
"""

from __future__ import annotations

import argparse
import collections
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import strategies as S  # noqa: E402
from strategies import curve  # noqa: E402

# Wider exit set: adds fast scalps and long holds.
EXITS = [(0.15, 0.10, 60), (0.15, 0.10, 300), (0.3, 0.15, 120), (0.3, 0.15, 600),
         (0.6, 0.3, 1200), (1.0, 0.3, 1200), (2.0, 0.5, 3600)]


def first_buyer(c, delay, t_lo, t_hi):
    """4. Buy right after the coin is created (fill lands delay + 1.5 s later)."""
    t = c.get("created")
    if t and t_lo <= t < t_hi:
        return t + delay
    return None


def breakout(c, win, min_vol, min_buyers, max_age, t_lo, t_hi):
    """5. Volume breakout: in the last `win` s, buys >= min_vol SOL from >= min_buyers wallets."""
    if not c.get("created"):
        return None
    dq = collections.deque()
    vol = 0.0
    buyers = collections.Counter()
    for t, is_buy, user, sol, v_sol, v_tok in c["trades"]:
        if t - c["created"] > max_age or t >= t_hi:
            return None
        if is_buy:
            dq.append((t, user, sol))
            vol += sol
            buyers[user] += 1
        while dq and dq[0][0] < t - win:
            _, u, s = dq.popleft()
            vol -= s
            buyers[u] -= 1
            if not buyers[u]:
                del buyers[u]
        if t >= t_lo and vol >= min_vol and len(buyers) >= min_buyers:
            return t
    return None


def big_sell_bounce(c, min_sell, min_drop, min_mcap, t_lo, t_hi):
    """6. After one big sell knocks the price down, buy the bounce."""
    prev = None
    for t, is_buy, user, sol, v_sol, v_tok in c["trades"]:
        p = curve.price(v_sol, v_tok)
        if prev and not is_buy and sol >= min_sell and curve.mcap_sol(*prev) >= min_mcap:
            if p <= curve.price(*prev) * (1 - min_drop) and t_lo <= t < t_hi:
                return t
        prev = (v_sol, v_tok)
        if t >= t_hi:
            return None
    return None


def near_migration(c, p_min, t_lo, t_hi):
    """7. Buy once the curve is p_min done, riding it into migration."""
    for t, is_buy, user, sol, v_sol, v_tok in c["trades"]:
        if t >= t_hi:
            return None
        if curve.progress(v_tok) >= p_min:
            return t if t >= t_lo else None
    return None


def make_creator_rep(coins):
    """8. Creators whose earlier coins migrated: buy their next coin at launch."""
    by_creator = collections.defaultdict(list)
    for c in coins.values():
        if c.get("created") and c.get("creator"):
            by_creator[c["creator"]].append(c)

    def creator_rep(c, min_done, t_lo, t_hi):
        t = c.get("created")
        if not t or not (t_lo <= t < t_hi):
            return None
        done = sum(1 for o in by_creator[c["creator"]] if o is not c and o["complete"] and o["complete"] < t)
        return t if done >= min_done else None
    return creator_rep


def momentum_long(c, win, rise, min_mcap, t_lo, t_hi):
    """9. Slower momentum: market cap up `rise`x over the last `win` s and above min_mcap."""
    hist = collections.deque()
    for t, is_buy, user, sol, v_sol, v_tok in c["trades"]:
        if t >= t_hi:
            return None
        mc = curve.mcap_sol(v_sol, v_tok)
        hist.append((t, mc))
        while hist and hist[0][0] < t - win:
            hist.popleft()
        if t >= t_lo and mc >= min_mcap and hist[0][0] <= t - win * 0.8 and mc >= hist[0][1] * rise:
            return t
    return None


def search(coins, name, fn, grid, t0, split, t1, out):
    best = None
    for params in grid:
        for ex in EXITS:
            p = S.backtest_simple(coins, fn, params, ex, t0, split)
            if len(p) >= 15 and (best is None or sum(p) > best[0]):
                best = (sum(p), params, ex, p)
    if best is None:
        line = f"\n{name}: fewer than 15 training trades for every setting"
        print(line)
        out.append(line)
        return
    s, params, ex, p = best
    test = S.backtest_simple(coins, fn, params, ex, split, t1 + 1)
    line = (f"\n{name}\n  best on train: params={params} exit(tp,sl,hold)={ex}"
            f"\n  train: {S.summary(p)}\n  TEST : {S.summary(test)}")
    print(line, flush=True)
    out.append(line)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data_dir")
    ap.add_argument("--test-hours", type=float, default=6)
    a = ap.parse_args()
    coins = S.load(os.path.expanduser(a.data_dir))
    t0 = min(c["ts"][0] for c in coins.values() if c["ts"])
    t1 = max(c["ts"][-1] for c in coins.values() if c["ts"])
    split = t1 - a.test_hours * 3600
    print(f"data {(t1 - t0) / 3600:.1f} h, train {(split - t0) / 3600:.1f} h, test {a.test_hours} h, coins {len(coins):,}", flush=True)
    out = []
    search(coins, "4. first buyer at launch", first_buyer, [(0,), (2,), (5,)], t0, split, t1, out)
    search(coins, "5. volume breakout (young coins)", breakout,
           [(w, v, b, age) for w in (20, 60) for v in (2, 5, 10) for b in (8, 20) for age in (120, 600)], t0, split, t1, out)
    search(coins, "6. big-sell bounce", big_sell_bounce,
           [(s, d, m) for s in (1, 3) for d in (0.15, 0.3) for m in (40, 80)], t0, split, t1, out)
    search(coins, "7. ride into migration", near_migration, [(p,) for p in (0.85, 0.92, 0.97)], t0, split, t1, out)
    search(coins, "8. proven creators", make_creator_rep(coins), [(1,), (2,)], t0, split, t1, out)
    search(coins, "9. slower momentum", momentum_long,
           [(w, r, m) for w in (300, 900) for r in (1.5, 2.5) for m in (60, 150)], t0, split, t1, out)


if __name__ == "__main__":
    main()
