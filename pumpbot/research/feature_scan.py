"""What predicts a winner? Every coin is judged at the moment its market cap first reaches
60 SOL (the live bot's minimum) within 30 min of launch. Outcome: buy 1 SOL there with the live
cost model and latency, sell on +100% / -35% / 20 min. Each feature is split into 4 equal
groups (cut points set on the older 65% of hours) and the average result per group is shown for
the older and the newest hours, so only patterns that repeat on unseen hours count.

    python research/feature_scan.py ~/pumpbot-data
"""
import os, statistics, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import research.strategies as S
from pumpbot import curve
S.SIZE = 1.0

data = os.path.expanduser(sys.argv[1] if len(sys.argv) > 1 else "~/pumpbot-data")
tracked = {l.split()[1] for l in open(os.path.join(os.path.dirname(__file__), "all_wallets.txt")) if len(l.split()) == 2}
coins = S.load(data)
rows = []
for c in coins.values():
    if not c.get("created") or len(c["trades"]) < 10:
        continue
    t0, dev = c["created"], c.get("creator")
    hold, buyers, vol, first_buyers = {}, set(), [], {}
    dev_sold = False; n_buys = n_sells = 0; max_buy = 0.0
    for i, (t, b, u, sol, vs, vt) in enumerate(c["trades"]):
        if t - t0 > 1800:
            break
        hold[u] = hold.get(u, 0) + (1 if b else -1) * (sol / max(vs, 1e-9) * vt)  # approx tokens
        if b:
            n_buys += 1; buyers.add(u); max_buy = max(max_buy, sol)
        else:
            n_sells += 1
            if u == dev: dev_sold = True
        vol.append((t, b, sol))
        mc = curve.mcap_sol(vs, vt)
        if mc >= 60 and t - t0 >= 20:
            age = t - t0
            w = [(x, y, z) for x, y, z in vol if x > t - 60]
            bs = sum(z for x, y, z in w if y); ss = sum(z for x, y, z in w if not y)
            pos = sorted((v for k, v in hold.items() if k != dev and v > 0), reverse=True)
            top10 = 100 * sum(pos[:10]) / curve.TOTAL_SUPPLY; top1 = 100 * (pos[0] if pos else 0) / curve.TOTAL_SUPPLY
            b_ = S.buy(c, t)
            if not b_:
                break
            tokens, cost, j = b_
            pnl = S.run_exit(c, tokens, cost, j, c["trades"][j][0], 1.0, 0.35, 1200)
            peak = max((curve.mcap_sol(x[4], x[5]) for x in c["trades"][j:j + 4000] if x[0] - t < 1200), default=mc)
            rows.append({"t": t, "pnl": pnl, "peak_x": peak / mc,
                         "age_s": age, "buyers": len(buyers), "buyers_per_min": 60 * len(buyers) / age,
                         "vol60": bs + ss, "buy_ratio60": bs / max(ss, 0.01), "sells_share": n_sells / max(n_buys + n_sells, 1),
                         "top10_pct": top10, "top1_pct": top1, "dev_sold": int(dev_sold),
                         "max_buy_sol": max_buy, "tracked_in": sum(1 for k in tracked if hold.get(k, 0) > 0),
                         "trades_per_min": 60 * (n_buys + n_sells) / age})
            break
rows.sort(key=lambda r: r["t"])
cut = int(len(rows) * 0.65); tr, te = rows[:cut], rows[cut:]
avg = lambda rs: (100 * sum(r["pnl"] for r in rs) / len(rs)) if rs else float("nan")
print(f"{len(rows)} coins reached 60 SOL mcap (train {len(tr)}, test {len(te)}); "
      f"all: train {avg(tr):+.1f}%/trade, test {avg(te):+.1f}%/trade; "
      f"share that 2x'd within 20 min: {100*sum(r['peak_x']>=2 for r in rows)/len(rows):.0f}%")
feats = [k for k in rows[0] if k not in ("t", "pnl", "peak_x")]
for f in feats:
    qs = statistics.quantiles([r[f] for r in tr], n=4) if len({r[f] for r in tr}) > 3 else sorted({r[f] for r in tr})[:3]
    def grp(r):
        return sum(r[f] > q for q in qs)
    line = []
    for g in range(len(qs) + 1):
        a, b = [r for r in tr if grp(r) == g], [r for r in te if grp(r) == g]
        line.append(f"G{g}[{len(a)}/{len(b)}] {avg(a):+5.1f}/{avg(b):+5.1f}")
    print(f"{f:15} cuts {[round(q, 2) for q in qs]} | " + " | ".join(line))
import json; json.dump(rows, open("research/cache/feature_rows.json", "w"))
