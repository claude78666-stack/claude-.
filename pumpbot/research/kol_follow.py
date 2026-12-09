"""Follow crypto influencers' (KOL) wallets: buy what they buy on pump.fun, at our real delay.

Wallets: research/kol_wallets.txt (kolscan.io daily/weekly/monthly leaderboards, 2026-12-10).
Uses the same execution model as research/strategies.py (1.25% fee, 1% slippage per fill,
1.5 s delay, curve price impact) at the live bot's size, 1 SOL.

Signal: the k-th different KOL buys the coin (k = 1, 2, 3) with at least `min_sol`.
Exit: take profit / stop / max hold, optionally also "sell when a KOL we followed sells".
Settings are chosen on the older 65% of hours and reported on the newest 35%.

    python research/kol_follow.py ~/pumpbot-data
"""

from __future__ import annotations

import itertools
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import research.strategies as S  # noqa: E402

S.SIZE = 1.0


def signals(coins, kols, k, min_sol, t_lo, t_hi):
    """(coin, t_signal, set of KOLs in) for every coin where the k-th distinct KOL buy lands in [t_lo, t_hi)."""
    out = []
    for c in coins.values():
        seen = []
        for t, is_buy, user, sol, v_sol, v_tok in c["trades"]:
            if is_buy and user in kols and sol >= min_sol and user not in seen:
                seen.append(user)
                if len(seen) == k:
                    if t_lo <= t < t_hi:
                        out.append((c, t, set(seen)))
                    break
    return out


def run(sigs, tp, sl, mh, mirror):
    pnls = []
    for c, t, leaders in sigs:
        b = S.buy(c, t)
        if not b:
            continue
        tokens, cost, i = b
        sig = (lambda tr, L=leaders: (not tr[1]) and tr[2] in L) if mirror else None
        pnls.append(S.run_exit(c, tokens, cost, i, c["trades"][i][0], tp, sl, mh, exit_signal=sig))
    return pnls


def main():
    data_dir = os.path.expanduser(sys.argv[1] if len(sys.argv) > 1 else "~/pumpbot-data")
    kols = set(open(os.path.join(os.path.dirname(__file__), "kol_wallets.txt")).read().split())
    coins = S.load(data_dir)
    ts = sorted(t for c in coins.values() for t in c["ts"][:1])
    t0, t1 = ts[0], max(c["ts"][-1] for c in coins.values() if c["ts"])
    cut = t0 + 0.65 * (t1 - t0)
    print(f"{len(kols)} KOL wallets | train {(cut - t0) / 3600:.1f} h | test {(t1 - cut) / 3600:.1f} h")

    grid = list(itertools.product((1, 2, 3), (0.3, 1.0, 3.0),
                                  (0.3, 1.0, 3.0), (0.15, 0.3, 0.5), (300, 1800, 7200), (False, True)))
    cache = {}
    results = []
    for k, min_sol, tp, sl, mh, mirror in grid:
        key = (k, min_sol)
        if key not in cache:
            cache[key] = (signals(coins, kols, k, min_sol, t0, cut), signals(coins, kols, k, min_sol, cut, t1 + 1))
        tr_sig, _ = cache[key]
        p = run(tr_sig, tp, sl, mh, mirror)
        if len(p) >= 10:
            results.append((sum(p), len(p), (k, min_sol, tp, sl, mh, mirror)))
    results.sort(reverse=True)
    print("\ntop 5 on training (older hours):")
    for tot, n, prm in results[:5]:
        print(f"  k={prm[0]} min_buy={prm[1]} tp=+{prm[2]:.0%} sl=-{prm[3]:.0%} max_hold={prm[4]}s mirror={prm[5]}: "
              f"{n} trades {tot:+.2f} SOL")
    print("\nsame settings on the unseen newest hours:")
    for tot, n, prm in results[:5]:
        k, min_sol, tp, sl, mh, mirror = prm
        p = run(cache[(k, min_sol)][1], tp, sl, mh, mirror)
        print(f"  k={k} min_buy={min_sol} ...: {S.summary(p)}")
    print("\nbaselines on unseen hours (plain copy, tp +100%, sl -30%, 30 min, mirror):")
    for k in (1, 2, 3):
        p = run(cache[(k, 1.0)][1], 1.0, 0.3, 1800, True)
        print(f"  {k} KOL(s) bought, min 1 SOL: {S.summary(p)}")


if __name__ == "__main__":
    main()
