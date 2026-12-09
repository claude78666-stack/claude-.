"""Pump.fun bonding-curve math (constant product on virtual reserves)."""

from __future__ import annotations

TOTAL_SUPPLY = 1_000_000_000.0
INITIAL_V_TOK = 1_073_000_000.0
INITIAL_REAL_TOK = 793_100_000.0  # tokens sold on the curve before it migrates


def price(v_sol: float, v_tok: float) -> float:
    """SOL per token."""
    return v_sol / v_tok if v_tok > 0 else 0.0


def mcap_sol(v_sol: float, v_tok: float) -> float:
    return price(v_sol, v_tok) * TOTAL_SUPPLY


def progress(v_tok: float) -> float:
    """Bonding-curve completion, 0..1 (1 = migrates to the AMM)."""
    return max(0.0, min(1.0, (INITIAL_V_TOK - v_tok) / INITIAL_REAL_TOK))


def buy_quote(v_sol: float, v_tok: float, sol_in: float, fee_bps: float) -> tuple[float, float, float]:
    """Spend `sol_in` (fee included). Returns (tokens_out, new_v_sol, new_v_tok)."""
    if sol_in <= 0 or v_sol <= 0 or v_tok <= 0:
        return 0.0, v_sol, v_tok
    net = sol_in / (1 + fee_bps / 10_000)
    k = v_sol * v_tok
    new_v_sol = v_sol + net
    new_v_tok = k / new_v_sol
    return v_tok - new_v_tok, new_v_sol, new_v_tok


def sell_quote(v_sol: float, v_tok: float, tokens: float, fee_bps: float) -> tuple[float, float, float]:
    """Sell `tokens`. Returns (sol_out_after_fee, new_v_sol, new_v_tok)."""
    if tokens <= 0 or v_sol <= 0 or v_tok <= 0:
        return 0.0, v_sol, v_tok
    k = v_sol * v_tok
    new_v_tok = v_tok + tokens
    new_v_sol = k / new_v_tok
    gross = v_sol - new_v_sol
    return gross * (1 - fee_bps / 10_000), new_v_sol, new_v_tok
