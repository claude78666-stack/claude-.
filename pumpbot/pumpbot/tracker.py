"""Per-coin state built from the trade stream."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field

from . import curve
from .events import CreateEvent, TradeEvent

FUNNEL_STAGES = ("seen", "rug", "bundle", "holders", "heat", "entered")


@dataclass
class TokenState:
    mint: str
    name: str
    symbol: str
    creator: str
    created_t: float
    create_slot: int
    v_sol: float
    v_tok: float
    last_trade_t: float = 0.0
    holders: dict = field(default_factory=dict)       # wallet -> tokens (from observed trades)
    buyers: set = field(default_factory=set)
    recent: deque = field(default_factory=deque)       # (t, is_buy, sol)
    dev_bought: float = 0.0
    dev_sold: float = 0.0
    bundle_tokens: float = 0.0
    n_buys: int = 0
    max_buy_sol: float = 0.0
    n_sells: int = 0
    complete: bool = False
    stage_reached: int = 0      # index into FUNNEL_STAGES of the furthest filter passed
    last_reject: str = ""
    bundle_slots: int = 1       # buys within this many slots of the create count as bundled
    devs: set = field(default_factory=set)  # creator + the wallet that signed the create

    @classmethod
    def from_create(cls, e: CreateEvent, bundle_slots: int = 1) -> "TokenState":
        return cls(bundle_slots=bundle_slots,
            mint=e.mint, name=e.name, symbol=e.symbol, creator=e.creator, created_t=e.t,
            create_slot=e.slot, v_sol=e.v_sol, v_tok=e.v_tok, last_trade_t=e.t,
            devs={e.creator, e.user},
        )

    # ---- updates -------------------------------------------------------
    def apply(self, e: TradeEvent, keep_window_s: float) -> None:
        if e.v_sol > 0 and e.v_tok > 0:  # a few events carry zeroed reserves; keep the last good ones
            self.v_sol, self.v_tok = e.v_sol, e.v_tok
        self.last_trade_t = e.t
        is_dev = e.user in self.devs
        bal = self.holders.get(e.user, 0.0)
        if e.is_buy:
            self.n_buys += 1
            self.max_buy_sol = max(self.max_buy_sol, e.sol)
            self.holders[e.user] = bal + e.tokens
            if is_dev:
                self.dev_bought += e.tokens
            else:
                self.buyers.add(e.user)
                if e.slot and e.slot <= self.create_slot + self.bundle_slots:
                    self.bundle_tokens += e.tokens
        else:
            self.n_sells += 1
            self.holders[e.user] = max(0.0, bal - e.tokens)
            if is_dev:
                self.dev_sold += e.tokens
        self.recent.append((e.t, e.is_buy, e.sol))
        cutoff = e.t - 2 * keep_window_s
        while self.recent and self.recent[0][0] < cutoff:
            self.recent.popleft()

    # ---- metrics -------------------------------------------------------
    @property
    def price(self) -> float:
        return curve.price(self.v_sol, self.v_tok)

    @property
    def mcap_sol(self) -> float:
        return curve.mcap_sol(self.v_sol, self.v_tok)

    @property
    def progress(self) -> float:
        return curve.progress(self.v_tok)

    def pct(self, tokens: float) -> float:
        return 100.0 * tokens / curve.TOTAL_SUPPLY

    def dev_hold_pct(self) -> float:
        return self.pct(sum(self.holders.get(w, 0.0) for w in self.devs))

    def top_holders_pct(self, n: int, exclude: set) -> tuple[float, float]:
        """(sum of top-n holders %, largest single holder %), excluding wallets in `exclude`."""
        bals = sorted((b for w, b in self.holders.items() if w not in exclude), reverse=True)[:n]
        if not bals:
            return 0.0, 0.0
        return self.pct(sum(bals)), self.pct(bals[0])

    def window_stats(self, now: float, window_s: float) -> dict:
        cur_vol = prev_vol = buy_sol = sell_sol = 0.0
        for t, is_buy, sol in self.recent:
            if t > now - window_s:
                cur_vol += sol
                if is_buy:
                    buy_sol += sol
                else:
                    sell_sol += sol
            elif t > now - 2 * window_s:
                prev_vol += sol
        return {"vol": cur_vol, "prev_vol": prev_vol, "buy_sol": buy_sol, "sell_sol": sell_sol}
