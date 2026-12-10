"""Same entry point as feature_scan (first time mcap >= 60 SOL), but vary trade size and exits
to see how much of the loss is costs/price impact vs bad exits. Older 65% vs newest 35%."""
import os, sys, itertools
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import research.strategies as S
from pumpbot import curve
coins = S.load(os.path.expanduser(sys.argv[1]))
pts = []
for c in coins.values():
    if not c.get("created"): continue
    for t, b, u, sol, vs, vt in c["trades"]:
        if t - c["created"] > 1800: break
        if t - c["created"] >= 20 and curve.mcap_sol(vs, vt) >= 60:
            pts.append((t, c)); break
pts.sort(key=lambda x: x[0]); cut = int(len(pts) * .65)
for size, (tp, sl, mh) in itertools.product((0.1, 0.3, 1.0), ((1.0, .35, 1200), (0.3, .15, 300), (0.5, .25, 600), (3.0, .5, 3600), (0.15, .10, 120))):
    S.SIZE = size; out = []
    for t, c in pts:
        b = S.buy(c, t)
        if b:
            tok, cost, j = b; out.append(S.run_exit(c, tok, cost, j, c["trades"][j][0], tp, sl, mh) / size)
    a, z = out[:int(len(out)*.65)], out[int(len(out)*.65):]
    print(f"size {size:3} SOL, tp +{tp:.0%} sl -{sl:.0%} {mh:4}s: older {100*sum(a)/len(a):+6.1f}%  newest {100*sum(z)/len(z):+6.1f}%  per trade")
