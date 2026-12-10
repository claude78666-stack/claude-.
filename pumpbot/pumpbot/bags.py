"""Value moon bags. While a coin is still on the pump.fun curve the engine prices it; after it
migrates, DexScreener's price in SOL (priceNative) is used. Read-only HTTP, no keys."""

from __future__ import annotations

import json
import urllib.request


def dexscreener_prices(mints: list[str]) -> dict[str, float]:
    """mint -> price in SOL per token, from the most liquid SOL pair DexScreener lists."""
    out: dict[str, tuple[float, float]] = {}
    for i in range(0, len(mints), 30):
        url = "https://api.dexscreener.com/tokens/v1/solana/" + ",".join(mints[i:i + 30])
        req = urllib.request.Request(url, headers={"User-Agent": "pumpbot-paper"})
        try:
            pairs = json.load(urllib.request.urlopen(req, timeout=20)) or []
        except Exception:
            continue
        for p in pairs:
            m = (p.get("baseToken") or {}).get("address")
            if (p.get("quoteToken") or {}).get("symbol") not in ("SOL", "WSOL"):
                continue
            try:
                px, liq = float(p.get("priceNative") or 0), float((p.get("liquidity") or {}).get("usd") or 0)
            except ValueError:
                continue
            if m and px > 0 and liq >= out.get(m, (0, -1))[1]:
                out[m] = (px, liq)
    return {m: v[0] for m, v in out.items()}


def value_bags(bags: list[dict], engine) -> list[dict]:
    """Return bags with a fresh value_sol (curve if still tracked, else DexScreener)."""
    from . import curve
    need = []
    for b in bags:
        tok = engine.tokens.get(b["mint"])
        if tok is not None and not tok.complete:
            sol, _, _ = curve.sell_quote(tok.v_sol, tok.v_tok, b["tokens"], engine.broker.cfg.fee_bps)
            b["value_sol"] = sol
        else:
            need.append(b)
    if need:
        px = dexscreener_prices([b["mint"] for b in need])
        for b in need:
            if b["mint"] in px:
                b["value_sol"] = px[b["mint"]] * b["tokens"]
    return bags
