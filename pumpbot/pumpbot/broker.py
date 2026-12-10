"""Paper broker: simulates fills on the bonding curve. Holds no keys, sends nothing."""

from __future__ import annotations

from dataclasses import dataclass, field

from . import curve
from .config import PaperConfig
from .tracker import TokenState


@dataclass
class Fill:
    t: float
    side: str
    sol: float        # SOL spent (buy, all costs) or received (sell, after costs)
    tokens: float
    price: float      # curve price at fill
    reason: str


@dataclass
class Position:
    id: int
    mint: str
    symbol: str
    name: str
    decided_t: float
    entry_metrics: dict
    opened_t: float = 0.0
    cost_sol: float = 0.0
    tokens_initial: float = 0.0
    tokens: float = 0.0
    proceeds_sol: float = 0.0
    peak_ret: float = 0.0
    ladder_done: int = 0
    dev_sold_at_entry: float = 0.0
    fills: list = field(default_factory=list)
    exit_reasons: list = field(default_factory=list)
    closed_t: float = 0.0
    bag_tokens: float = 0.0     # moon bag kept after the trade closed (never sold)
    # pending order: ("buy", size_sol) or ("sell", tokens, reason)
    pending: tuple | None = None
    pending_at: float = 0.0

    @property
    def is_open(self) -> bool:
        return self.closed_t == 0.0

    @property
    def cost_per_token(self) -> float:
        return self.cost_sol / self.tokens_initial if self.tokens_initial else 0.0

    @property
    def pnl_sol(self) -> float:
        return self.proceeds_sol - self.cost_sol


class PaperBroker:
    def __init__(self, cfg: PaperConfig):
        self.cfg = cfg
        self.balance = cfg.starting_balance_sol
        self._tx_cost = cfg.priority_fee_sol + cfg.base_fee_sol

    def liquidation_value(self, pos: Position, tok: TokenState, tokens: float | None = None) -> float:
        tokens = pos.tokens if tokens is None else tokens
        sol, _, _ = curve.sell_quote(tok.v_sol, tok.v_tok, tokens, self.cfg.fee_bps)
        return sol * (1 - self.cfg.extra_slippage_bps / 10_000)

    def ret(self, pos: Position, tok: TokenState) -> float:
        """Return on the tokens still held if sold now (fees + slippage included)."""
        if pos.tokens <= 0 or pos.cost_per_token <= 0:
            return 0.0
        return self.liquidation_value(pos, tok) / (pos.cost_per_token * pos.tokens) - 1

    def fill_buy(self, pos: Position, tok: TokenState, size_sol: float, t: float) -> bool:
        if self.balance < size_sol + self._tx_cost:
            return False
        tokens, _, _ = curve.buy_quote(tok.v_sol, tok.v_tok, size_sol, self.cfg.fee_bps)
        tokens *= 1 - self.cfg.extra_slippage_bps / 10_000
        if tokens <= 0:
            return False
        spent = size_sol + self._tx_cost
        self.balance -= spent
        pos.opened_t = t
        pos.cost_sol = spent
        pos.tokens = pos.tokens_initial = tokens
        pos.fills.append(Fill(t, "buy", spent, tokens, tok.price, "entry"))
        return True

    def fill_sell(self, pos: Position, tok: TokenState, tokens: float, reason: str, t: float) -> float:
        tokens = min(tokens, pos.tokens)
        if tokens <= 0:
            return 0.0
        got = max(0.0, self.liquidation_value(pos, tok, tokens) - self._tx_cost)
        self.balance += got
        pos.tokens -= tokens
        pos.proceeds_sol += got
        pos.fills.append(Fill(t, "sell", got, tokens, tok.price, reason))
        pos.exit_reasons.append(reason)
        if pos.tokens <= pos.tokens_initial * 1e-6:
            pos.tokens = 0.0
            pos.closed_t = t
        return got
