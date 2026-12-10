"""Event-driven engine. Runs the same way on the live feed and on recorded data."""

from __future__ import annotations

import logging
import time
from collections import Counter
from datetime import datetime, timezone

from .broker import PaperBroker, Position
from .config import Config
from .events import CompleteEvent, CreateEvent, Event, TradeEvent
from .journal import Journal
from .strategy import check_exit, evaluate_entry
from .tracker import FUNNEL_STAGES, TokenState

log = logging.getLogger("pumpbot")


def _day(t: float) -> str:
    return datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%d")


class Engine:
    def __init__(self, cfg: Config, broker: PaperBroker, journal: Journal | None = None,
                 smart_wallets: set | None = None):
        self.cfg = cfg
        self.broker = broker
        self.journal = journal
        self.top_up_sol = 0.0  # deposit this much when the money runs out (0 = never)
        self.market_min: dict[int, float] = {}   # minute -> SOL traded on all of pump.fun
        self.market_t0 = None
        self.deposited = 0.0
        self.smart_wallets = smart_wallets or set()
        self.tokens: dict[str, TokenState] = {}
        self.creator_launches: Counter = Counter()
        self.positions: dict[str, Position] = {}   # open or pending, by mint
        self.closed: list[Position] = []
        self.attempted: set[str] = set()
        self.funnel: Counter = Counter()
        self.day_pnl: Counter = Counter()
        self.events = 0
        self.trades_seen = 0
        self._next_id = 1
        self._last_tick = 0.0
        self._last_prune = 0.0
        self.now = 0.0
        self.log = log
        self.bags: list = []   # moon bags: dicts with mint, symbol, tokens, cost_sol, t
        self.cancel_on_dev_sold = True  # copy strategy buys after devs may have sold

    # ------------------------------------------------------------------ events
    def on_event(self, e: Event) -> None:
        self.events += 1
        self.now = max(self.now, e.t)
        if isinstance(e, TradeEvent):
            self.trades_seen += 1
            m = int(e.t // 60)
            self.market_min[m] = self.market_min.get(m, 0.0) + e.sol
            if self.market_t0 is None:
                self.market_t0 = e.t
            if len(self.market_min) > 61:
                for k in [k for k in self.market_min if k < m - 60]:
                    del self.market_min[k]
            tok = self.tokens.get(e.mint)
            if tok is not None:
                tok.apply(e, self.cfg.entry.window_s)
                pos = self.positions.get(e.mint)
                if pos is not None:
                    self._service(pos, tok, e.t)
                else:
                    self._maybe_enter(tok, e.t)
        elif isinstance(e, CreateEvent):
            if e.mint not in self.tokens:
                self.tokens[e.mint] = TokenState.from_create(e, self.cfg.entry.bundle_slots)
                self.creator_launches[e.creator] += 1
                self.funnel[FUNNEL_STAGES[0]] += 1
        elif isinstance(e, CompleteEvent):
            tok = self.tokens.get(e.mint)
            if tok is not None:
                tok.complete = True
                pos = self.positions.get(e.mint)
                if pos is not None:
                    self._service(pos, tok, e.t)
        if e.t - self._last_tick >= 0.5:
            self.tick(e.t)

    def tick(self, now: float) -> None:
        """Time-based work: pending fills and exits on coins with no new trades."""
        self._last_tick = now
        self.now = max(self.now, now)
        for mint, pos in list(self.positions.items()):
            tok = self.tokens.get(mint)
            if tok is not None:
                self._service(pos, tok, now)
        if now - self._last_prune >= 5:
            self._prune(now)

    # ----------------------------------------------------------------- entries
    def _risk_blocks(self, now: float) -> str | None:
        r = self.cfg.risk
        if not r.trading_enabled:
            return "trading paused"
        if len(self.positions) >= r.max_open_positions:
            return "max open positions"
        if self.broker.balance - r.position_size_sol < r.min_balance_sol:
            if not (self.top_up_sol and not self.positions and self._top_up(now)):
                return "balance too low"
        if -self.day_pnl[_day(now)] >= r.daily_loss_limit_sol:
            return "daily loss limit hit"
        if r.min_market_volume_sol and self.market_volume_1h(now) < r.min_market_volume_sol:
            return "market quiet"
        return None

    def market_volume_1h(self, now: float) -> float:
        """SOL traded on all of pump.fun in the last hour (scaled up from what we have during the first hour)."""
        m = int(now // 60)
        vol = sum(v for k, v in self.market_min.items() if k > m - 60)
        seen = min(3600.0, now - (self.market_t0 or now))
        return vol * 3600 / seen if seen >= 600 else float("inf")

    def _top_up(self, now: float) -> bool:
        """The account is empty (nothing open, too little cash to trade): add top_up_sol."""
        self.broker.balance += self.top_up_sol
        self.deposited += self.top_up_sol
        self.log.warning("TOP-UP  balance ran out: added %.2f SOL, balance now %.4f SOL",
                    self.top_up_sol, self.broker.balance)
        if self.journal:
            self.journal.deposit(self.top_up_sol, self.broker.balance)
        return True

    def _maybe_enter(self, tok: TokenState, now: float) -> None:
        if tok.mint in self.attempted or tok.complete:
            return
        age = now - tok.created_t
        if age < self.cfg.entry.min_age_s or age > self.cfg.entry.max_age_s:
            return  # only judge coins when a buy is actually allowed
        v = evaluate_entry(tok, now, self.cfg.entry, self.creator_launches[tok.creator],
                           self.smart_wallets)
        tok.stage_reached = max(tok.stage_reached, v.stage)
        tok.last_reject = "" if v.passed else v.reason
        if not v.passed:
            return
        block = self._risk_blocks(now)
        if block:
            tok.last_reject = f"risk: {block}"
            return
        self.attempted.add(tok.mint)
        pos = Position(id=self._next_id, mint=tok.mint, symbol=tok.symbol, name=tok.name,
                       decided_t=now, entry_metrics=v.metrics)
        self._next_id += 1
        pos.pending = ("buy", self.cfg.risk.position_size_sol)
        pos.pending_at = now + self.cfg.paper.latency_ms / 1000
        self.positions[tok.mint] = pos
        self.log.info("SIGNAL  %-10s %s mcap=%.1f SOL buyers=%d vol30s=%.2f SOL",
                 tok.symbol[:10], tok.mint, tok.mcap_sol, len(tok.buyers), v.metrics["window_vol_sol"])

    # --------------------------------------------------------- position upkeep
    def _service(self, pos: Position, tok: TokenState, now: float) -> None:
        if pos.pending is not None:
            if now >= pos.pending_at:
                self._fill_pending(pos, tok, now)
            return
        if not pos.is_open or pos.tokens <= 0:
            return
        ret = self.broker.ret(pos, tok)
        pos.peak_ret = max(pos.peak_ret, ret)
        action = check_exit(
            ret=ret, peak_ret=pos.peak_ret, ladder_done=pos.ladder_done,
            held_s=now - pos.opened_t, idle_s=now - tok.last_trade_t,
            dev_sold_since_entry=tok.dev_sold > pos.dev_sold_at_entry,
            complete=tok.complete, cfg=self.cfg.exit,
        )
        if action is None:
            return
        if action.fraction_of_initial >= 1:
            tokens = pos.tokens
        else:
            tokens = min(pos.tokens, action.fraction_of_initial * pos.tokens_initial)
            pos.ladder_done += 1
        bag = self._bag_size(pos)
        if bag > 0:
            tokens = min(tokens, max(0.0, pos.tokens - bag))
            if tokens <= pos.tokens_initial * 1e-6:
                self._keep_bag(pos, tok, now)
                return
        pos.pending = ("sell", tokens, f"{action.reason} ({ret*100:+.0f}%)")
        # A migrated curve can't be traded here any more: settle at its last price.
        delay = 0 if tok.complete else self.cfg.paper.latency_ms / 1000
        pos.pending_at = now + delay
        if delay == 0:
            self._fill_pending(pos, tok, now)

    def _fill_pending(self, pos: Position, tok: TokenState, now: float) -> None:
        kind = pos.pending[0]
        if kind == "buy":
            pos.pending = None
            if (self.cancel_on_dev_sold and tok.dev_sold > 0) or tok.complete:
                self.log.info("CANCEL  %-10s dev sold / migrated before our buy landed", tok.symbol[:10])
                del self.positions[pos.mint]
                return
            if not self.broker.fill_buy(pos, tok, pos_size := self.cfg.risk.position_size_sol, now):
                self.log.info("CANCEL  %-10s not enough balance", tok.symbol[:10])
                del self.positions[pos.mint]
                return
            pos.dev_sold_at_entry = tok.dev_sold
            self._save(pos)
            tok.stage_reached = len(FUNNEL_STAGES) - 1
            self.log.info("BUY     %-10s %.3f SOL -> %.0f tokens @ mcap %.1f SOL (balance %.3f)",
                     tok.symbol[:10], pos_size, pos.tokens, tok.mcap_sol, self.broker.balance)
            return
        _, tokens, reason = pos.pending
        pos.pending = None
        got = self.broker.fill_sell(pos, tok, tokens, reason, now)
        self.log.info("SELL    %-10s %s -> %.4f SOL", tok.symbol[:10], reason, got)
        bag = self._bag_size(pos)
        if bag > 0 and pos.is_open and pos.tokens <= bag * 1.0001 and not reason.startswith("take profit"):
            self._keep_bag(pos, tok, now)
            return
        if not pos.is_open:
            self._finalize(pos)
        else:
            self._save(pos)

    def _bag_size(self, pos: Position) -> float:
        """Tokens to keep forever: only once a take profit has filled (house money)."""
        pct = self.cfg.exit.moon_bag_pct
        if pct <= 0 or pos.ladder_done < 1 or pos.tokens_initial <= 0:
            return 0.0
        return min(pos.tokens, pct / 100 * pos.tokens_initial)

    def _keep_bag(self, pos: Position, tok: TokenState, now: float) -> None:
        """Close the trade but keep its last tokens as a moon bag (cost counted, value not)."""
        pos.pending = None
        pos.bag_tokens = pos.tokens
        bag = {"mint": pos.mint, "symbol": pos.symbol, "tokens": pos.tokens, "t": now,
               "cost_sol": pos.cost_per_token * pos.tokens,
               "value_sol": self.broker.liquidation_value(pos, tok), "migrated": tok.complete}
        self.bags.append(bag)
        pos.exit_reasons.append(f"moon bag kept ({100 * pos.tokens / pos.tokens_initial:.0f}%)")
        pos.tokens = 0.0
        pos.closed_t = now
        self.log.info("BAG     %-10s keeping %.0f tokens forever (worth %.4f SOL now)",
                      tok.symbol[:10], bag["tokens"], bag["value_sol"])
        if self.journal:
            self.journal.add_bag(bag)
        self._finalize(pos)

    def _finalize(self, pos: Position) -> None:
        self.positions.pop(pos.mint, None)
        self.closed.append(pos)
        self.day_pnl[_day(pos.closed_t)] += pos.pnl_sol
        self.log.info("CLOSED  %-10s pnl %+.4f SOL (%+.1f%%) held %.0fs | balance %.4f SOL",
                 pos.symbol[:10], pos.pnl_sol, 100 * pos.pnl_sol / pos.cost_sol,
                 pos.closed_t - pos.opened_t, self.broker.balance)
        self._save(pos)

    def _save(self, pos: Position) -> None:
        if self.journal:
            self.journal.sync(pos, self.broker.balance)

    def _prune(self, now: float) -> None:
        self._last_prune = now
        horizon = self.cfg.entry.max_age_s + 10
        for mint in [m for m, t in self.tokens.items()
                     if m not in self.positions and now - t.created_t > horizon]:
            tok = self.tokens.pop(mint)
            self._count_funnel(tok)

    def _count_funnel(self, tok: TokenState) -> None:
        for i in range(1, tok.stage_reached + 1):  # "seen" is counted at launch
            self.funnel[FUNNEL_STAGES[i]] += 1

    # ----------------------------------------------------------------- finish
    def shutdown(self, now: float | None = None) -> None:
        """Close whatever is still open at the current curve price."""
        now = now or self.now or time.time()
        for mint, pos in list(self.positions.items()):
            tok = self.tokens[mint]
            if pos.tokens_initial == 0:  # buy never filled
                del self.positions[mint]
                continue
            pos.pending = None
            self.broker.fill_sell(pos, tok, pos.tokens, "session end", now)
            self._finalize(pos)
        for tok in self.tokens.values():
            self._count_funnel(tok)
        self.tokens.clear()

    def summary(self) -> dict:
        wins = [p for p in self.closed if p.pnl_sol > 0]
        pnl = sum(p.pnl_sol for p in self.closed)
        return {
            "events": self.events,
            "trades_seen": self.trades_seen,
            "tracked_now": len(self.tokens),
            "open_positions": sum(1 for p in self.positions.values() if p.tokens > 0),
            "closed_trades": len(self.closed),
            "win_rate": len(wins) / len(self.closed) if self.closed else 0.0,
            "realized_pnl_sol": pnl,
            "balance_sol": self.broker.balance,
            "funnel": {s: self.funnel[s] for s in FUNNEL_STAGES},
        }
