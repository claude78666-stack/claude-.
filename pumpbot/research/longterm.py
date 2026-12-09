"""Lasting coin or pump-and-dump? Offline study of every coin that migrated in the recordings.

Nothing here touches the live bot or the wallet.

    python research/longterm.py extract ~/pumpbot-data     # features at migration, from recordings
    python research/longterm.py fetch                      # post-migration prices (free public APIs)
    python research/longterm.py analyze                    # label, train on older, test on newest

`fetch` uses DexScreener (token -> PumpSwap pool) and GeckoTerminal (5-minute candles,
free tier: about 30 calls a minute). Results are cached in research/cache/.

The trade studied: buy on PumpSwap a few minutes after a coin migrates, hold for hours.
Costs: 1% fee + 1% slippage per side, 0.0005 SOL per transaction.
"""

from __future__ import annotations

import collections
import glob
import json
import math
import os
import random
import sys
import time
import urllib.request

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from research.strategies import read_lines  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache")
COINS_JSON = os.path.join(CACHE, "migrated.json")
POOLS_JSON = os.path.join(CACHE, "pools.json")
OHLCV_DIR = os.path.join(CACHE, "ohlcv")
UA = {"User-Agent": "pumpbot-research/1.0", "Accept": "application/json"}

SIDE_COST = 0.02          # fee + slippage, each side
TX = 0.0005
SIZE = 0.05
ENTRY_DELAY_S = 300       # buy 5 minutes after migration
TOTAL_SUPPLY = 1_000_000_000


# ---------------------------------------------------------------- 1. extract
def extract(data_dir):
    coins = {}
    files = sorted(glob.glob(os.path.join(data_dir, "rec-*.jsonl.gz")))
    for path in files:
        for line in read_lines(path):
            try:
                e = json.loads(line)
            except ValueError:
                continue
            m, ty = e.get("mint"), e.get("type")
            if ty == "create":
                c = coins.setdefault(m, {"trades": [], "complete": None})
                c["created"], c["creator"] = e["t"], e.get("creator")
            elif ty == "trade":
                c = coins.setdefault(m, {"trades": [], "complete": None})
                c["trades"].append((e["t"], e["is_buy"], e["user"], e["sol"], e["tokens"], e["v_sol"], e["v_tok"]))
                c.setdefault("creator", e.get("creator"))
            elif ty == "complete" and m in coins:
                coins[m]["complete"] = e["t"]
        print(f"  read {os.path.basename(path)}  coins={len(coins):,}", file=sys.stderr)

    launches = collections.Counter(c.get("creator") for c in coins.values() if c.get("created"))
    out = []
    for mint, c in coins.items():
        if not c["complete"] or not c.get("created") or len(c["trades"]) < 20:
            continue                      # need the whole life on the curve
        tr = sorted(c["trades"])
        t_mig = c["complete"]
        tr = [x for x in tr if x[0] <= t_mig + 1]
        hold = collections.defaultdict(float)
        buyers, sellers = set(), set()
        buy_sol = sell_sol = 0.0
        dev_bought = dev_sold = 0.0
        late = [x for x in tr if x[0] >= t_mig - 300]
        for t, is_buy, user, sol, tok, *_ in tr:
            if is_buy:
                hold[user] += tok
                buyers.add(user)
                buy_sol += sol
            else:
                hold[user] -= tok
                sellers.add(user)
                sell_sol += sol
            if user == c.get("creator"):
                if is_buy:
                    dev_bought += tok
                else:
                    dev_sold += tok
        bal = sorted((v for v in hold.values() if v > 0), reverse=True)
        late_buy = sum(x[3] for x in late if x[1])
        late_sell = sum(x[3] for x in late if not x[1])
        # how fast buyers churned: share of buyers who also sold
        churn = len(buyers & sellers) / max(len(buyers), 1)
        # first-minute sniping: share of tokens bought in the first 10 s
        snipe = sum(x[4] for x in tr if x[1] and x[0] <= c["created"] + 10) / TOTAL_SUPPLY
        # biggest single buy as share of all buy volume
        max_buy = max((x[3] for x in tr if x[1]), default=0) / max(buy_sol, 1e-9)
        # peak-to-migration: did the price fall back before migration?
        f = {
            "mint": mint,
            "created": c["created"],
            "migrated": t_mig,
            "age_min": (t_mig - c["created"]) / 60,
            "n_trades": len(tr),
            "n_buyers": len(buyers),
            "n_sellers": len(sellers),
            "buy_sell": buy_sol / max(sell_sol, 1e-9),
            "vol_sol": buy_sol + sell_sol,
            "top1_pct": 100 * bal[0] / TOTAL_SUPPLY if bal else 0,
            "top10_pct": 100 * sum(bal[:10]) / TOTAL_SUPPLY,
            "holders": len(bal),
            "dev_launches": launches.get(c.get("creator"), 0),
            "dev_sold_frac": dev_sold / dev_bought if dev_bought else 0,
            "late5_buy_sell": late_buy / max(late_sell, 1e-9),
            "late5_trades": len(late),
            "churn": churn,
            "snipe_pct": 100 * snipe,
            "max_buy_share": max_buy,
            "trades_per_min": len(tr) / max((t_mig - c["created"]) / 60, 1e-9),
            "mig_price": tr[-1][5] / tr[-1][6],
        }
        out.append(f)
    os.makedirs(CACHE, exist_ok=True)
    with open(COINS_JSON, "w") as fh:
        json.dump(out, fh)
    print(f"{len(out)} migrated coins with full curve history -> {COINS_JSON}")


# ---------------------------------------------------------------- 2. fetch
def get_json(url, tries=4):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(20 * (k + 1))
                continue
            if e.code == 404:
                return None
            time.sleep(3)
        except Exception:
            time.sleep(3)
    return None


def fetch():
    coins = json.load(open(COINS_JSON))
    pools = json.load(open(POOLS_JSON)) if os.path.exists(POOLS_JSON) else {}
    todo = [c["mint"] for c in coins if c["mint"] not in pools]
    for i in range(0, len(todo), 30):
        batch = todo[i:i + 30]
        js = get_json("https://api.dexscreener.com/tokens/v1/solana/" + ",".join(batch)) or []
        best = {}
        for p in js:
            m = p.get("baseToken", {}).get("address")
            if m not in batch or p.get("quoteToken", {}).get("symbol") not in ("SOL", "WSOL"):
                continue
            liq = (p.get("liquidity") or {}).get("usd") or 0
            if m not in best or liq > best[m]["liq"]:
                best[m] = {"pool": p["pairAddress"], "dex": p.get("dexId"), "liq": liq,
                           "price_native": p.get("priceNative"), "fdv": p.get("fdv")}
        for m in batch:
            pools[m] = best.get(m)
        json.dump(pools, open(POOLS_JSON, "w"))
        print(f"  pools {min(i + 30, len(todo))}/{len(todo)}", file=sys.stderr)
        time.sleep(1.2)

    os.makedirs(OHLCV_DIR, exist_ok=True)
    n = 0
    for c in coins:
        p = pools.get(c["mint"])
        path = os.path.join(OHLCV_DIR, c["mint"] + ".json")
        if not p or os.path.exists(path):
            continue
        url = (f"https://api.geckoterminal.com/api/v2/networks/solana/pools/{p['pool']}/ohlcv/minute"
               f"?aggregate=5&limit=1000&currency=token")
        js = get_json(url)
        rows = (((js or {}).get("data") or {}).get("attributes") or {}).get("ohlcv_list") if js else None
        json.dump(rows or [], open(path, "w"))
        n += 1
        if n % 10 == 0:
            print(f"  candles {n}", file=sys.stderr)
        time.sleep(2.2)          # free tier: 30 calls a minute
    print("fetch done")


# ---------------------------------------------------------------- 3. analyze
FEATURES = ["age_min", "n_trades", "n_buyers", "buy_sell", "vol_sol", "top1_pct", "top10_pct",
            "holders", "dev_launches", "dev_sold_frac", "late5_buy_sell", "late5_trades",
            "churn", "snipe_pct", "max_buy_share", "trades_per_min"]


def path_after(c):
    """[(t, open, high, low, close)] in SOL per token, from migration on (sorted)."""
    path = os.path.join(OHLCV_DIR, c["mint"] + ".json")
    if not os.path.exists(path):
        return None
    rows = json.load(open(path))
    return sorted(rows, key=lambda r: r[0])


def price_at(rows, t, fallback):
    """Close of the last candle that started at or before t (no candle = no trades = price held)."""
    px = fallback
    for r in rows:
        if r[0] > t:
            break
        px = r[4]
    return px


def trade(rows, c, t_entry, horizon_s, sl, tp, trail, liq_usd):
    """Buy at the price in force at t_entry, then walk later candles; exit by rules or at horizon."""
    entry = price_at(rows, t_entry, c["mig_price"])
    if not entry or entry <= 0:
        return None
    peak = entry
    exit_px = None
    for r in rows:
        t, o, h, lo, cl = r[:5]
        if t <= t_entry:
            continue
        if t - t_entry > horizon_s:
            break
        if lo <= entry * (1 - sl):
            exit_px = min(o, entry * (1 - sl))      # a gap down fills at the open
            break
        if tp and h >= entry * (1 + tp):
            exit_px = entry * (1 + tp)
            break
        peak = max(peak, h)
        if trail and peak >= entry * 1.3 and lo <= peak * (1 - trail):
            exit_px = min(o, peak * (1 - trail))
            break
    if exit_px is None:
        exit_px = price_at(rows, t_entry + horizon_s, c["mig_price"])
        if (liq_usd or 0) < 200:
            exit_px *= 0.5                       # almost no liquidity left to sell into
    return SIZE * (exit_px / entry) * (1 - SIDE_COST) ** 2 - SIZE - 2 * TX


def label(rows, c, t_entry, horizon_s):
    entry = price_at(rows, t_entry, c["mig_price"])
    if not entry or entry <= 0:
        return None
    return price_at(rows, t_entry + horizon_s, c["mig_price"]) / entry


def logistic_fit(X, y, l2=1.0, iters=600, lr=0.1):
    n, d = len(X), len(X[0])
    w = [0.0] * (d + 1)
    for _ in range(iters):
        g = [0.0] * (d + 1)
        for xi, yi in zip(X, y):
            z = w[-1] + sum(a * b for a, b in zip(w, xi))
            p = 1 / (1 + math.exp(-max(min(z, 30), -30)))
            for j in range(d):
                g[j] += (p - yi) * xi[j]
            g[-1] += p - yi
        for j in range(d):
            w[j] -= lr * (g[j] / n + l2 * w[j] / n)
        w[-1] -= lr * g[-1] / n
    return w


def prep(coins):
    """log-scale skewed features, then standardize on training stats."""
    def raw(c):
        return [math.log1p(max(c[f], 0)) for f in FEATURES]
    return raw


def analyze(test_frac=0.35, horizon_h=6.0):
    coins = json.load(open(COINS_JSON))
    pools = json.load(open(POOLS_JSON)) if os.path.exists(POOLS_JSON) else {}
    horizon = horizon_h * 3600
    now = time.time()
    rows_by = {}
    data = []
    no_pool = no_rows = too_new = 0
    for c in sorted(coins, key=lambda c: c["migrated"]):
        if not pools.get(c["mint"]):
            no_pool += 1
            continue
        rows = path_after(c)
        if rows is None:
            no_rows += 1
            continue
        if c["migrated"] + ENTRY_DELAY_S + horizon > now:
            too_new += 1
            continue
        mult = label(rows, c, c["migrated"] + ENTRY_DELAY_S, horizon)
        if mult is None:
            continue
        rows_by[c["mint"]] = rows
        c["mult"] = mult
        data.append(c)
    print(f"coins: {len(coins)} migrated | no pool {no_pool} | no candles {no_rows} | "
          f"too new for {horizon_h:g} h {too_new} | usable {len(data)}")
    if len(data) < 30:
        print("not enough coins yet")
        return
    mults = sorted(c["mult"] for c in data)
    q = lambda p: mults[int(p * (len(mults) - 1))]
    print(f"price {horizon_h:g} h after buying (5 min after migration), as a multiple of entry:")
    print(f"  10% {q(.1):.2f}  25% {q(.25):.2f}  median {q(.5):.2f}  75% {q(.75):.2f}  90% {q(.9):.2f}")
    lasting = sum(1 for m in mults if m >= 1.0)
    dumped = sum(1 for m in mults if m < 0.5)
    print(f"  lasting (>= entry): {lasting} ({100*lasting/len(mults):.0f}%) | "
          f"dumped (< half): {dumped} ({100*dumped/len(mults):.0f}%)")

    cut = int(len(data) * (1 - test_frac))
    train, test = data[:cut], data[cut:]
    raw = prep(data)
    Xtr = [raw(c) for c in train]
    mu = [sum(col) / len(col) for col in zip(*Xtr)]
    sd = [max((sum((v - m) ** 2 for v in col) / len(col)) ** 0.5, 1e-9) for col, m in zip(zip(*Xtr), mu)]
    z = lambda c: [(v - m) / s for v, m, s in zip(raw(c), mu, sd)]
    ytr = [1 if c["mult"] >= 1.0 else 0 for c in train]
    w = logistic_fit([z(c) for c in train], ytr)
    score = lambda c: w[-1] + sum(a * b for a, b in zip(w, z(c)))

    print("\nwhat the model learned (positive = more likely to last):")
    for f, wt in sorted(zip(FEATURES, w), key=lambda x: -abs(x[1])):
        print(f"  {f:16s} {wt:+.2f}")

    # exit rules and score threshold picked on training only
    grid = []
    for sl in (0.3, 0.5, 0.7):
        for tp in (0, 1.0, 3.0):
            for trail in (0, 0.35):
                for hz in (1, 3, horizon_h):
                    for thr_q in (0, 0.5, 0.7, 0.85):
                        grid.append((sl, tp, trail, hz, thr_q))
    tr_scores = sorted(score(c) for c in train)

    def run(group, sl, tp, trail, hz, thr):
        pn = [trade(rows_by[c["mint"]], c, c["migrated"] + ENTRY_DELAY_S, hz * 3600, sl, tp, trail,
                    pools[c["mint"]]["liq"])
              for c in group if score(c) >= thr]
        return [p for p in pn if p is not None]

    best = None
    for sl, tp, trail, hz, thr_q in grid:
        thr = tr_scores[int(thr_q * (len(tr_scores) - 1))] if thr_q else -1e9
        pn = run(train, sl, tp, trail, hz, thr)
        if len(pn) < 10:
            continue
        tot = sum(pn)
        if best is None or tot > best[0]:
            best = (tot, sl, tp, trail, hz, thr_q, thr, len(pn))
    tot, sl, tp, trail, hz, thr_q, thr, n = best
    print(f"\nbest on training ({len(train)} coins): stop -{sl:.0%}, take profit "
          f"{'+%d%%' % (tp*100) if tp else 'none'}, trail {trail or 'none'}, hold max {hz:g} h, "
          f"buy only top {100*(1-thr_q):.0f}% by score -> {n} trades, {tot:+.3f} SOL")

    def show(name, pn):
        if not pn:
            print(f"  {name:34s} no trades")
            return
        wins = sum(1 for p in pn if p > 0)
        print(f"  {name:34s} {len(pn):4d} trades  {100*wins/len(pn):3.0f}% wins  "
              f"{sum(pn):+.3f} SOL  ({100*sum(pn)/(SIZE*len(pn)):+.1f}% per trade)")

    print(f"\nunseen newest {len(test)} coins:")
    show("model + rules (picked on training)", run(test, sl, tp, trail, hz, thr))
    show("same rules, buy every migration", run(test, sl, tp, trail, hz, -1e9))
    show("hold 6 h, no stops, buy all", run(test, 0.999, 0, 0, horizon_h, -1e9))
    # random baseline with the same number of picks
    picked = [c for c in test if score(c) >= thr]
    if picked:
        rs = []
        for _ in range(200):
            sample = random.sample(test, len(picked))
            rs.append(sum(run(sample, sl, tp, trail, hz, -1e9)))
        rs.sort()
        print(f"  random picks, same count (200 draws): median {rs[100]:+.3f}, 90th pct {rs[180]:+.3f} SOL")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "extract":
        extract(os.path.expanduser(sys.argv[2] if len(sys.argv) > 2 else "~/pumpbot-data"))
    elif cmd == "fetch":
        fetch()
    elif cmd == "analyze":
        analyze(horizon_h=float(sys.argv[2]) if len(sys.argv) > 2 else 6.0)
    else:
        print(__doc__)
