"""Copy strategy: follow a list of tracked wallets (user's tracker list, pump.fun callout earners,
kolscan KOLs) on the pump.fun curve.

Entry: a tracked wallet buys at least `min_sol`, and `wait_s` seconds later it still holds the
coin (it did not dump on its followers). We buy then, at our normal latency.
Exit: take profit, stop loss, max hold, or as soon as a wallet we followed sells.

Backtest (research/tracked_check.py, 2026-12-10): the only rule that was positive on both the
older hours it was picked on and the newest hours it never saw. Small sample; paper only.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass

from .broker import Position
from .engine import Engine
from .events import CreateEvent, Event, TradeEvent
from .tracker import TokenState


@dataclass
class CopySettings:
    wait_s: float = 120.0       # leader must still hold this long after buying
    min_sol: float = 0.3        # ignore leader buys smaller than this
    take_profit_pct: float = 50.0
    stop_loss_pct: float = 25.0
    max_hold_s: float = 1800.0
    follow_window_s: float = 7200.0   # keep watching a coin this long after launch


def load_wallets(path: str) -> dict[str, str]:
    out = {}
    for line in open(path):
        parts = line.split()
        if not parts or parts[0].startswith("#"):
            continue
        name, addr = (parts[0], parts[1]) if len(parts) > 1 else (parts[0][:6], parts[0])
        out[addr] = name
    return out


class CopyEngine(Engine):
    def __init__(self, cfg, broker, journal, leaders: dict[str, str], s: CopySettings | None = None):
        super().__init__(cfg, broker, journal)
        self.log = logging.getLogger("pumpbot.copy")
        self.leaders = leaders
        self.s = s or CopySettings()
        self.watch: dict[str, dict[str, float]] = {}   # mint -> {leader: first buy time}
        self.followed: dict[str, set] = {}             # mint -> leaders we copied
        self.cancel_on_dev_sold = False
        self.leader_sold = None

    def on_event(self, e: Event) -> None:
        if isinstance(e, TradeEvent) and e.user in self.leaders:
            tok = self.tokens.get(e.mint)
            if tok is not None:
                if e.is_buy and e.sol >= self.s.min_sol and e.mint not in self.attempted:
                    self.watch.setdefault(e.mint, {}).setdefault(e.user, e.t)
                elif not e.is_buy:
                    self.watch.get(e.mint, {}).pop(e.user, None)
                    pos = self.positions.get(e.mint)
                    if pos is not None and e.user in self.followed.get(e.mint, ()):
                        self.leader_sold = (e.mint, self.leaders[e.user])
        super().on_event(e)

    # The base engine's own entry filter is replaced by the copy signal.
    def _maybe_enter(self, tok: TokenState, now: float) -> None:
        return

    def tick(self, now: float) -> None:
        for mint, firsts in list(self.watch.items()):
            tok = self.tokens.get(mint)
            if tok is None or tok.complete or mint in self.attempted:
                self.watch.pop(mint, None)
                continue
            ready = [u for u, t in firsts.items()
                     if now - t >= self.s.wait_s and tok.holders.get(u, 0) > 0]
            if not ready:
                continue
            block = self._risk_blocks(now)
            if block:
                continue
            self.watch.pop(mint, None)
            self.attempted.add(mint)
            self.followed[mint] = set(ready)
            pos = Position(id=self._next_id, mint=mint, symbol=tok.symbol, name=tok.name, decided_t=now,
                           entry_metrics={"leaders": ",".join(self.leaders[u] for u in ready),
                                          "mcap_sol": round(tok.mcap_sol, 1)})
            self._next_id += 1
            pos.pending = ("buy", self.cfg.risk.position_size_sol)
            pos.pending_at = now + self.cfg.paper.latency_ms / 1000
            self.positions[mint] = pos
            self.log.info("COPY    %-10s %s still held by %s, mcap=%.1f SOL",
                          tok.symbol[:10], mint, pos.entry_metrics["leaders"], tok.mcap_sol)
        super().tick(now)

    def _service(self, pos: Position, tok: TokenState, now: float) -> None:
        if pos.pending is not None or not pos.is_open or pos.tokens <= 0:
            return super()._service(pos, tok, now)
        ret = self.broker.ret(pos, tok)
        pos.peak_ret = max(pos.peak_ret, ret)
        reason = None
        sold = self.leader_sold
        if sold and sold[0] == pos.mint:
            reason = f"{sold[1]} sold"
            self.leader_sold = None
        elif ret * 100 >= self.s.take_profit_pct:
            reason = "take profit"
        elif ret * 100 <= -self.s.stop_loss_pct:
            reason = "stop loss"
        elif now - pos.opened_t >= self.s.max_hold_s:
            reason = "max hold"
        elif tok.complete:
            reason = "migrated"
        if reason is None:
            return
        pos.pending = ("sell", pos.tokens, f"{reason} ({ret*100:+.0f}%)")
        delay = 0 if tok.complete else self.cfg.paper.latency_ms / 1000
        pos.pending_at = now + delay
        if delay == 0:
            self._fill_pending(pos, tok, now)

    def _prune(self, now: float) -> None:
        self._last_prune = now
        for mint in [m for m, t in self.tokens.items()
                     if m not in self.positions and m not in self.watch
                     and now - t.created_t > self.s.follow_window_s]:
            self.tokens.pop(mint)
