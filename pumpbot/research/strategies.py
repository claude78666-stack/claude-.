"""Offline test of three new strategy ideas on the hourly recordings.

Nothing here touches the live bot or the wallet. It reads rec-*.jsonl.gz, splits time
into a training part (older) and an unseen test part (newest hours), picks each
strategy's best settings on training only, then reports them on the test part.

Costs match the live paper broker: 1.25% curve fee, 1% extra slippage on every fill,
0.000505 SOL per transaction, 1.5 s from decision to fill. A position still open when
its coin migrates is sold at the last curve price minus a 15% haircut (we have no AMM
data after migration, and prices usually drop there).

    python research/strategies.py ~/pumpbot-data --test-hours 6
"""

from __future__ import annotations

import argparse
import bisect
import collections
import glob
import gzip
import itertools
import json
import os
import sys
import zlib

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from pumpbot import curve  # noqa: E402

FEE_BPS = 125
SLIP = 0.01
TX = 0.000505
LAT = 1.5
SIZE = 0.05
MIGRATE_HAIRCUT = 0.15


# ---------------------------------------------------------------- loading
def read_lines(path):
    """Yield lines of a gzip file, stopping quietly at the first damaged byte."""
    d = zlib.decompressobj(16 + zlib.MAX_WBITS)
    buf = b""
    with open(path, "rb") as f:
        while True:
            chunk = f.read(1 << 20)
            if not chunk:
                break
            try:
                buf += d.decompress(chunk)
            except zlib.error:
                break
            *lines, buf = buf.split(b"\n")
            yield from lines
            if d.eof:
                rest = d.unused_data
                d = zlib.decompressobj(16 + zlib.MAX_WBITS)
                try:
                    buf += d.decompress(rest)
                except zlib.error:
                    break


def load(data_dir):
    files = sorted(glob.glob(os.path.join(data_dir, "rec-*.jsonl.gz")))
    coins = {}  # mint -> dict(created, creator, trades=[(t, is_buy, user, sol, v_sol, v_tok)], complete)
    for path in files:
        for line in read_lines(path):
            try:
                e = json.loads(line)
            except ValueError:
                continue
            m = e.get("mint")
            ty = e.get("type")
            if ty == "create":
                coins.setdefault(m, {"trades": [], "complete": None})
                coins[m]["created"] = e["t"]
                coins[m]["creator"] = e["creator"]
            elif ty == "trade":
                c = coins.get(m)
                if c is None:
                    c = coins[m] = {"trades": [], "complete": None, "created": None}
                c["trades"].append((e["t"], e["is_buy"], e["user"], e["sol"], e["v_sol"], e["v_tok"]))
            elif ty == "complete" and m in coins:
                coins[m]["complete"] = e["t"]
        print(f"  read {os.path.basename(path)}  coins={len(coins):,}", file=sys.stderr)
    for c in coins.values():
        c["trades"].sort(key=lambda x: x[0])
        c["ts"] = [x[0] for x in c["trades"]]
    return coins


# ---------------------------------------------------------------- execution model
def state_at(c, t):
    """Curve state of the first trade at or after t (what a fill at t would meet)."""
    i = bisect.bisect_left(c["ts"], t)
    if i >= len(c["trades"]):
        return None
    tr = c["trades"][i]
    return tr[4], tr[5], i


def buy(c, t):
    st = state_at(c, t + LAT)
    if not st:
        return None
    v_sol, v_tok, i = st
    if curve.progress(v_tok) >= 0.999:
        return None
    tokens, _, _ = curve.buy_quote(v_sol, v_tok, SIZE, FEE_BPS)
    return tokens * (1 - SLIP), SIZE + TX, i


def sell_value(v_sol, v_tok, tokens):
    sol, _, _ = curve.sell_quote(v_sol, v_tok, tokens, FEE_BPS)
    return sol * (1 - SLIP) - TX


def run_exit(c, tokens, cost, i0, t_open, tp, sl, max_hold, exit_signal=None):
    """Walk trades after entry; return pnl. exit_signal(trade) -> True triggers a sell."""
    tr = c["trades"]
    decided = None
    for j in range(i0 + 1, len(tr)):
        t, is_buy, user, sol, v_sol, v_tok = tr[j]
        if decided is not None:
            if t >= decided:
                return sell_value(v_sol, v_tok, tokens) - cost
            continue
        val = sell_value(v_sol, v_tok, tokens)
        r = (val + TX) / cost - 1
        if r >= tp or r <= -sl or t - t_open >= max_hold or (exit_signal and exit_signal(tr[j])):
            decided = t + LAT
    # ran out of trades: migrated, or data ended
    t, _, _, _, v_sol, v_tok = tr[-1]
    val = sell_value(v_sol, v_tok, tokens)
    if c["complete"]:
        val = val * (1 - MIGRATE_HAIRCUT)
    return val - cost


# ---------------------------------------------------------------- strategies
def late_signals(c, min_age, p_lo, p_hi, min_buy_ratio, t_lo, t_hi):
    """First moment a coin is old enough, inside the progress band, with buyers in charge."""
    if not c.get("created"):
        return None
    tr = c["trades"]
    win = collections.deque()
    bsum = ssum = 0.0
    for t, is_buy, user, sol, v_sol, v_tok in tr:
        win.append((t, is_buy, sol))
        if is_buy:
            bsum += sol
        else:
            ssum += sol
        while win and win[0][0] < t - 300:
            _, b, s = win.popleft()
            if b:
                bsum -= s
            else:
                ssum -= s
        if t < t_lo or t >= t_hi:
            continue
        if t - c["created"] < min_age:
            continue
        p = curve.progress(v_tok)
        if p_lo <= p <= p_hi and bsum >= 3 and bsum >= min_buy_ratio * max(ssum, 1e-9):
            return t
    return None


def dip_signals(c, min_peak_mcap, dip, rebound, t_lo, t_hi):
    """Coin reached min_peak_mcap, fell `dip` from its peak, then rose `rebound` off the low."""
    if not c.get("created"):
        return None
    peak = 0.0
    low = None
    for t, is_buy, user, sol, v_sol, v_tok in c["trades"]:
        mc = curve.mcap_sol(v_sol, v_tok)
        if mc > peak:
            peak, low = mc, None
            continue
        if peak < min_peak_mcap:
            continue
        if mc <= peak * (1 - dip):
            low = mc if low is None else min(low, mc)
        elif low is not None and mc >= low * (1 + rebound) and mc < peak:
            if t_lo <= t < t_hi:
                return t
            if t >= t_hi:
                return None
    return None


_entry_cache = {}


def backtest_simple(coins, signal_fn, params, exit_params, t_lo, t_hi):
    key = (signal_fn.__name__, params, t_lo, t_hi)
    if key not in _entry_cache:
        ents = []
        for c in coins.values():
            t = signal_fn(c, *params, t_lo, t_hi)
            if t is None:
                continue
            b = buy(c, t)
            if b:
                ents.append((c, b))
        _entry_cache[key] = ents
    pnls = []
    for c, (tokens, cost, i) in _entry_cache[key]:
        pnls.append(run_exit(c, tokens, cost, i, c["trades"][i][0], *exit_params))
    return pnls


# ---- copy wallets
def wallet_scores(coins, t_lo, t_hi, min_coins):
    """Per-wallet realized SOL over coins they bought AND fully traded inside the window."""
    per = collections.defaultdict(lambda: collections.defaultdict(float))
    for m, c in coins.items():
        for t, is_buy, user, sol, v_sol, v_tok in c["trades"]:
            if t_lo <= t < t_hi:
                per[user][m] += -sol if is_buy else sol
    out = {}
    for w, by_mint in per.items():
        if len(by_mint) < min_coins:
            continue
        vals = list(by_mint.values())
        out[w] = (sum(vals), sum(v > 0 for v in vals) / len(vals), len(vals))
    return out


def copy_backtest(coins, wallets, min_buy_sol, exit_params, t_lo, t_hi):
    pnls = []
    for c in coins.values():
        for t, is_buy, user, sol, v_sol, v_tok in c["trades"]:
            if not (t_lo <= t < t_hi):
                continue
            if is_buy and user in wallets and sol >= min_buy_sol:
                b = buy(c, t)
                if b:
                    tokens, cost, i = b
                    sig = lambda tr, u=user: (not tr[1]) and tr[2] == u  # leader sells -> we sell
                    pnls.append(run_exit(c, tokens, cost, i, c["trades"][i][0], *exit_params, exit_signal=sig))
                break  # one entry per coin
    return pnls


def summary(pnls):
    if not pnls:
        return "0 trades"
    w = sum(p > 0 for p in pnls)
    return f"{len(pnls)} trades, {100 * w / len(pnls):.0f}% wins, {sum(pnls):+.3f} SOL, avg {sum(pnls) / len(pnls) / SIZE * 100:+.1f}%"


EXITS = [(tp, sl, mh) for tp in (0.3, 0.6, 1.0) for sl in (0.15, 0.3) for mh in (300, 1200)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data_dir")
    ap.add_argument("--test-hours", type=float, default=6)
    a = ap.parse_args()
    coins = load(os.path.expanduser(a.data_dir))
    t_all = [c["ts"][0] for c in coins.values() if c["ts"]]
    t0, t1 = min(t_all), max(c["ts"][-1] for c in coins.values() if c["ts"])
    split = t1 - a.test_hours * 3600
    print(f"data {(t1 - t0) / 3600:.1f} h, train {(split - t0) / 3600:.1f} h, test {a.test_hours} h, coins {len(coins):,}")
    # Signals near the split could still be held into the test window; that only uses
    # the trades that follow, so it is fair. Wallet scores use train trades only.

    results = {}

    def search(name, fn, grid):
        best = None
        for params in grid:
            for ex in EXITS:
                p = backtest_simple(coins, fn, params, ex, t0, split)
                s = sum(p)
                if len(p) >= 15 and (best is None or s > best[0]):
                    best = (s, params, ex, p)
        if best is None:
            print(f"\n{name}: no settings with 15+ training trades")
            return
        s, params, ex, p = best
        test = backtest_simple(coins, fn, params, ex, split, t1 + 1)
        print(f"\n{name}\n  best on train: params={params} exit(tp,sl,hold)={ex}\n  train: {summary(p)}\n  TEST : {summary(test)}")
        results[name] = (params, ex, sum(p), sum(test), len(test))

    search("1. buy later (old coins near migration)", late_signals,
           [(age, lo, hi, r) for age in (900, 1800) for lo, hi in ((0.5, 0.8), (0.7, 0.95)) for r in (1.5, 3.0)])
    search("2. buy after a dip", dip_signals,
           [(pk, d, rb) for pk in (60, 120) for d in (0.3, 0.5) for rb in (0.15, 0.3)])

    best = None
    for min_coins, top, min_win, min_buy in itertools.product((5, 10), (20, 100), (0.5, 0.6), (0.3, 1.0)):
        sc = wallet_scores(coins, t0, split - 3 * 3600, min_coins)  # score on early train
        picked = {w for w, (s, wr, n) in sorted(sc.items(), key=lambda kv: -kv[1][0])[:top] if s > 0 and wr >= min_win}
        if not picked:
            continue
        for ex in EXITS:
            p = copy_backtest(coins, picked, min_buy, ex, split - 3 * 3600, split)  # validate on late train
            if len(p) >= 15 and (best is None or sum(p) > best[0]):
                best = (sum(p), (min_coins, top, min_win, min_buy), ex, p)
    if best:
        s, params, ex, p = best
        min_coins, top, min_win, min_buy = params
        sc = wallet_scores(coins, t0, split, min_coins)  # rescore on all train, then test
        picked = {w for w, (s_, wr, n) in sorted(sc.items(), key=lambda kv: -kv[1][0])[:top] if s_ > 0 and wr >= min_win}
        test = copy_backtest(coins, picked, min_buy, ex, split, t1 + 1)
        print(f"\n3. copy wallets\n  best on train: (min_coins,top,min_win,min_buy)={params} exit={ex} wallets={len(picked)}"
              f"\n  train(last 3h): {summary(p)}\n  TEST : {summary(test)}")
        results["3. copy wallets"] = (params, ex, s, sum(test), len(test))
        with open(os.path.join(os.path.dirname(__file__), "smart_wallets_candidate.txt"), "w") as f:
            f.write("\n".join(sorted(picked)) + "\n")
    else:
        print("\n3. copy wallets: no settings with 15+ trades")

    json.dump({k: list(v) for k, v in results.items()}, open(os.path.join(os.path.dirname(__file__), "results.json"), "w"), indent=1)


if __name__ == "__main__":
    main()
