"""Workflow idea: "look at coins tracked wallets are buying, especially ones they haven't sold yet".

Signal: a KOL (research/kol_wallets.txt) bought a coin and has sold none of it `wait_s` seconds
later; we buy then (after the first-minutes insider selling). Optionally require k KOLs still in.
Exit: take profit / stop / max hold, or when a held KOL sells. 1 SOL size, live cost model.
Settings picked on the older 65% of hours, reported on the newest 35%.

    python research/kol_holding.py ~/pumpbot-data
"""

from __future__ import annotations

import bisect
import itertools
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import research.strategies as S  # noqa: E402

S.SIZE = 1.0


def signals(coins, kols, wait_s, k, min_sol, t_lo, t_hi):
    out = []
    for c in coins.values():
        first_buy, sold = {}, {}
        for t, is_buy, user, sol, v_sol, v_tok in c["trades"]:
            if user not in kols:
                continue
            if is_buy and sol >= min_sol and user not in first_buy:
                first_buy[user] = t
            elif not is_buy and user not in sold:
                sold[user] = t
        best = None
        for u, tb in first_buy.items():
            t_sig = tb + wait_s
            holders = [w for w, b in first_buy.items() if b <= t_sig and sold.get(w, 1e18) > t_sig]
            if u in holders and len(holders) >= k:
                if best is None or t_sig < best[0]:
                    best = (t_sig, set(holders))
        if best and t_lo <= best[0] < t_hi:
            i = bisect.bisect_left(c["ts"], best[0])
            if i < len(c["trades"]):          # coin still trading at signal time
                out.append((c, best[0], best[1]))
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
    t0 = min(c["ts"][0] for c in coins.values() if c["ts"])
    t1 = max(c["ts"][-1] for c in coins.values() if c["ts"])
    cut = t0 + 0.65 * (t1 - t0)
    print(f"train {(cut - t0) / 3600:.1f} h | test {(t1 - cut) / 3600:.1f} h")
    cache, res = {}, []
    for wait_s, k, min_sol, tp, sl, mh, mirror in itertools.product(
            (120, 300, 900), (1, 2), (0.5, 2.0), (0.5, 1.0, 3.0), (0.25, 0.4), (1800, 7200), (False, True)):
        key = (wait_s, k, min_sol)
        if key not in cache:
            cache[key] = (signals(coins, kols, wait_s, k, min_sol, t0, cut),
                          signals(coins, kols, wait_s, k, min_sol, cut, t1 + 1))
        p = run(cache[key][0], tp, sl, mh, mirror)
        if len(p) >= 8:
            res.append((sum(p), (wait_s, k, min_sol, tp, sl, mh, mirror)))
    res.sort(reverse=True)
    print("top 5 on training -> same settings on unseen hours:")
    for tot, prm in res[:5]:
        wait_s, k, min_sol, tp, sl, mh, mirror = prm
        ptr = run(cache[(wait_s, k, min_sol)][0], tp, sl, mh, mirror)
        pte = run(cache[(wait_s, k, min_sol)][1], tp, sl, mh, mirror)
        print(f"  wait {wait_s}s, {k} KOL(s) holding, buy>={min_sol} SOL, tp +{tp:.0%}, sl -{sl:.0%}, "
              f"hold {mh}s, mirror {mirror}\n    train: {S.summary(ptr)}\n    test:  {S.summary(pte)}")


if __name__ == "__main__":
    main()
