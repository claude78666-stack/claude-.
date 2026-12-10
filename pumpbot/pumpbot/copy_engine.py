"""Wallet tracker + copy strategy (paper).

The moment a tracked wallet buys a pump.fun coin:
  1. SIGNAL is logged.
  2. DD checks run on the coin (dev holding / dev sold, bundle, top-10 and single-holder share,
     market cap range, how far along the curve is).
  3. A potential score is computed from the wallet's own track record (win rate, average round
     trip, how many trades we have seen), how many tracked wallets are in, and the buy size.
  4. If the checks pass and the score is high enough, buy at our normal latency.
Exit: sell before the wallet usually sells (a fraction of its median hold time, learned from the
recordings and updated live), or the moment it sells, or on take profit / stop loss.

Each wallet's profile (hold time, win rate, net SOL) is learned from what we observe: seeded from
`wallet_profile.json` (research/wallet_profile.py) and updated live as round trips complete.
"""

from __future__ import annotations

import json
import logging
import os
import statistics
from dataclasses import dataclass, field

from .broker import Position
from .engine import Engine
from .events import Event, TradeEvent
from .tracker import TokenState


@dataclass
class CopySettings:
    min_sol: float = 0.3            # ignore tracked buys smaller than this
    # DD checks
    block_dev_sold: bool = True     # skip coins whose creator already sold
    max_dev_hold_pct: float = 10.0
    max_bundle_pct: float = 25.0
    max_top10_pct: float = 45.0     # tracked wallets themselves are not counted
    max_single_holder_pct: float = 12.0
    min_mcap_sol: float = 28.0
    max_mcap_sol: float = 400.0
    max_progress: float = 0.95
    # wallet track record
    min_round_trips: int = 3
    min_win_rate: float = 0.5
    min_median_hold_s: float = 8.0  # can't copy a wallet that flips faster than our latency
    min_score: float = 2.0
    # exits
    hold_frac: float = 0.6          # sell at this fraction of the wallet's median hold
    take_profit_pct: float = 60.0
    stop_loss_pct: float = 25.0
    max_hold_s: float = 1800.0
    follow_window_s: float = 7200.0
    start_t: float = 0.0            # (backtests) no entries before this time


@dataclass
class WalletProfile:
    holds: list = field(default_factory=list)   # seconds from first buy to first sell
    pnls: list = field(default_factory=list)    # SOL out - SOL in per round trip

    @property
    def n(self) -> int:
        return len(self.pnls)

    @property
    def win_rate(self) -> float:
        return sum(p > 0 for p in self.pnls) / self.n if self.n else 0.0

    @property
    def median_hold(self) -> float:
        return statistics.median(self.holds) if self.holds else 0.0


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
    def __init__(self, cfg, broker, journal, leaders: dict[str, str], s: CopySettings | None = None,
                 profile_path: str = ""):
        super().__init__(cfg, broker, journal)
        self.log = logging.getLogger("pumpbot.copy")
        self.leaders = leaders
        self.s = s or CopySettings()
        self.cancel_on_dev_sold = False
        self.profiles: dict[str, WalletProfile] = {}
        self.profile_path = profile_path
        if profile_path and os.path.exists(profile_path):
            for w, d in json.load(open(profile_path)).items():
                self.profiles[w] = WalletProfile(list(d.get("holds", [])), list(d.get("pnls", [])))
        self.open_legs: dict[tuple, list] = {}       # (wallet, mint) -> [first buy t, sol in, sol out]
        self.followed: dict[str, dict] = {}         # mint -> {"leader", "sell_at"}
        self.leader_sold: str | None = None
        self.signals = 0
        self.rejects: dict[str, int] = {}

    # --------------------------------------------------------------- tracking
    def _track(self, e: TradeEvent) -> None:
        key = (e.user, e.mint)
        leg = self.open_legs.get(key)
        if e.is_buy:
            if leg is None:
                self.open_legs[key] = [e.t, e.sol, 0.0, False]
            elif not leg[3]:
                leg[1] += e.sol
            return
        if leg is None:
            return
        leg[2] += e.sol
        if not leg[3]:                    # first sell: record the hold time
            leg[3] = True
            self.profiles.setdefault(e.user, WalletProfile()).holds.append(e.t - leg[0])

    def _close_legs(self, mint: str) -> None:
        """Coin left our window: book each tracked wallet's round trip on it."""
        for key in [k for k in self.open_legs if k[1] == mint]:
            t, sol_in, sol_out, sold = self.open_legs.pop(key)
            if sold and sol_in > 0:
                self.profiles.setdefault(key[0], WalletProfile()).pnls.append(sol_out - sol_in)

    def save_profiles(self) -> None:
        if self.profile_path:
            json.dump({w: {"holds": p.holds[-200:], "pnls": p.pnls[-200:]} for w, p in self.profiles.items()},
                      open(self.profile_path, "w"))

    # ----------------------------------------------------------------- events
    def on_event(self, e: Event) -> None:
        if isinstance(e, TradeEvent) and e.user in self.leaders:
            tok = self.tokens.get(e.mint)
            if tok is not None:
                self._track(e)
                pos = self.positions.get(e.mint)
                if not e.is_buy and pos is not None and self.followed.get(e.mint, {}).get("leader") == e.user:
                    self.leader_sold = e.mint
                super().on_event(e)       # update the coin first, then judge it
                if e.is_buy and e.sol >= self.s.min_sol:
                    self._on_leader_buy(e, tok)
                return
        super().on_event(e)

    def _reject(self, why: str) -> None:
        k = why.split(" ")[0]
        self.rejects[k] = self.rejects.get(k, 0) + 1

    def _on_leader_buy(self, e: TradeEvent, tok: TokenState) -> None:
        if e.mint in self.attempted or e.mint in self.positions or tok.complete or e.t < self.s.start_t:
            return
        self.signals += 1
        s, name = self.s, self.leaders[e.user]
        prof = self.profiles.get(e.user, WalletProfile())
        # --- DD checks
        top10, top1 = tok.top_holders_pct(10, exclude=tok.devs | set(self.leaders))
        checks = [
            (s.block_dev_sold and tok.dev_sold > 0, "dev sold"),
            (tok.dev_hold_pct() > s.max_dev_hold_pct, f"dev holds {tok.dev_hold_pct():.0f}%"),
            (tok.pct(tok.bundle_tokens) > s.max_bundle_pct, f"bundled {tok.pct(tok.bundle_tokens):.0f}%"),
            (top10 > s.max_top10_pct, f"top10 {top10:.0f}%"),
            (top1 > s.max_single_holder_pct, f"whale {top1:.0f}%"),
            (not s.min_mcap_sol <= tok.mcap_sol <= s.max_mcap_sol, f"mcap {tok.mcap_sol:.0f}"),
            (tok.progress > s.max_progress, "curve almost done"),
            (prof.n < s.min_round_trips, f"wallet unknown ({prof.n} trades seen)"),
            (prof.n >= s.min_round_trips and prof.win_rate < s.min_win_rate, f"wallet wins {prof.win_rate:.0%}"),
            (prof.median_hold < s.min_median_hold_s, f"wallet flips in {prof.median_hold:.0f}s"),
        ]
        for bad, why in checks:
            if bad:
                self._reject(why)
                self.log.debug("SKIP    %-10s %s bought: %s", tok.symbol[:10], name, why)
                return
        # --- potential score
        in_now = sum(1 for w in self.leaders if tok.holders.get(w, 0) > 0)
        avg_pnl = sum(prof.pnls) / prof.n
        score = (2 * (prof.win_rate - 0.5) * 4          # 0..2 for 50%..100% wins
                 + min(max(avg_pnl, -1), 2)              # their average SOL per round trip
                 + 0.5 * (in_now - 1)                    # other tracked wallets in
                 + (0.5 if e.sol >= 2 else 0))           # conviction size
        if score < s.min_score:
            self._reject("low score")
            return
        block = self._risk_blocks(e.t)
        if block:
            self._reject("risk")
            return
        self.attempted.add(e.mint)
        sell_at = e.t + max(s.hold_frac * prof.median_hold, 3.0)
        self.followed[e.mint] = {"leader": e.user, "sell_at": sell_at}
        pos = Position(id=self._next_id, mint=e.mint, symbol=tok.symbol, name=tok.name, decided_t=e.t,
                       entry_metrics={"leader": name, "score": round(score, 2), "wallet_win": round(prof.win_rate, 2),
                                      "wallet_hold_s": round(prof.median_hold), "tracked_in": in_now,
                                      "mcap_sol": round(tok.mcap_sol, 1), "top10_pct": round(top10, 1)})
        self._next_id += 1
        pos.pending = ("buy", self.cfg.risk.position_size_sol)
        pos.pending_at = e.t + self.cfg.paper.latency_ms / 1000
        self.positions[e.mint] = pos
        self.log.info("SIGNAL  %-10s %s bought %.2f SOL | score %.1f, wins %.0f%%, holds ~%.0fs, %d tracked in, "
                      "mcap %.0f SOL -> copy, sell by +%.0fs", tok.symbol[:10], name, e.sol, score,
                      100 * prof.win_rate, prof.median_hold, in_now, tok.mcap_sol, sell_at - e.t)

    def _maybe_enter(self, tok: TokenState, now: float) -> None:
        return   # entries come only from tracked-wallet buys

    # ------------------------------------------------------------------- exits
    def _service(self, pos: Position, tok: TokenState, now: float) -> None:
        if pos.pending is not None or not pos.is_open or pos.tokens <= 0:
            return super()._service(pos, tok, now)
        ret = self.broker.ret(pos, tok)
        pos.peak_ret = max(pos.peak_ret, ret)
        f = self.followed.get(pos.mint, {})
        name = self.leaders.get(f.get("leader"), "?")
        reason = None
        if self.leader_sold == pos.mint:
            reason, self.leader_sold = f"{name} sold", None
        elif now >= f.get("sell_at", float("inf")):
            reason = f"before {name} usually sells"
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
                     if m not in self.positions and now - t.created_t > self.s.follow_window_s]:
            self.tokens.pop(mint)
            self.followed.pop(mint, None)
            self._close_legs(mint)
