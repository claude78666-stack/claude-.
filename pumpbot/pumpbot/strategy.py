"""Entry filters and exit rules. Pure functions: easy to test and to tune."""

from __future__ import annotations

from dataclasses import dataclass

from .config import EntryConfig, ExitConfig
from .tracker import TokenState


@dataclass
class Verdict:
    passed: bool
    stage: int          # furthest funnel stage passed (see tracker.FUNNEL_STAGES)
    reason: str
    metrics: dict


def evaluate_entry(tok: TokenState, now: float, cfg: EntryConfig,
                   creator_launches: int, smart_wallets: set) -> Verdict:
    age = now - tok.created_t
    top10, top1 = tok.top_holders_pct(10, exclude=tok.devs)
    w = tok.window_stats(now, cfg.window_s)
    m = {
        "age_s": round(age, 1),
        "mcap_sol": round(tok.mcap_sol, 2),
        "progress": round(tok.progress, 3),
        "dev_hold_pct": round(tok.dev_hold_pct(), 2),
        "dev_sold": tok.dev_sold > 0,
        "creator_launches": creator_launches,
        "bundle_pct": round(tok.pct(tok.bundle_tokens), 2),
        "top10_pct": round(top10, 2),
        "top1_pct": round(top1, 2),
        "unique_buyers": len(tok.buyers),
        "window_vol_sol": round(w["vol"], 3),
        "prev_vol_sol": round(w["prev_vol"], 3),
        "buy_sol": round(w["buy_sol"], 3),
        "sell_sol": round(w["sell_sol"], 3),
    }

    # 1. rug / dev
    if tok.dev_sold > 0:
        return Verdict(False, 0, "dev sold", m)
    if m["dev_hold_pct"] > cfg.max_dev_hold_pct:
        return Verdict(False, 0, f"dev holds {m['dev_hold_pct']}%", m)
    if creator_launches > cfg.max_creator_launches:
        return Verdict(False, 0, f"serial launcher ({creator_launches})", m)
    if tok.progress > cfg.max_progress:
        return Verdict(False, 0, "curve too far along", m)

    # 2. bundle / snipers
    if m["bundle_pct"] > cfg.max_bundle_pct:
        return Verdict(False, 1, f"bundled {m['bundle_pct']}%", m)

    # 3. holders
    if top10 > cfg.max_top10_pct:
        return Verdict(False, 2, f"top10 {m['top10_pct']}%", m)
    if top1 > cfg.max_single_holder_pct:
        return Verdict(False, 2, f"whale {m['top1_pct']}%", m)
    if len(tok.buyers) < cfg.min_unique_buyers:
        return Verdict(False, 2, f"{len(tok.buyers)} buyers", m)
    if cfg.min_smart_wallets:
        smart = sum(1 for wlt in smart_wallets if tok.holders.get(wlt, 0) > 0)
        m["smart_wallets"] = smart
        if smart < cfg.min_smart_wallets:
            return Verdict(False, 2, f"{smart} smart wallets", m)

    # 4. heat
    if age < cfg.min_age_s:
        return Verdict(False, 3, "too young", m)
    if not (cfg.min_mcap_sol <= tok.mcap_sol <= cfg.max_mcap_sol):
        return Verdict(False, 3, f"mcap {m['mcap_sol']}", m)
    if cfg.max_window_volume_sol and w["vol"] > cfg.max_window_volume_sol:
        return Verdict(False, 3, "too hot", m)
    if cfg.max_single_buy_sol and tok.max_buy_sol > cfg.max_single_buy_sol:
        return Verdict(False, 3, f"big buyer {tok.max_buy_sol:.1f} SOL", m)
    if w["vol"] < cfg.min_window_volume_sol:
        return Verdict(False, 3, "low volume", m)
    if w["vol"] < cfg.min_volume_growth * max(w["prev_vol"], 1e-9):
        return Verdict(False, 3, "volume not accelerating", m)
    if w["buy_sol"] < cfg.min_buy_sell_ratio * w["sell_sol"]:
        return Verdict(False, 3, "sell pressure", m)
    return Verdict(True, 4, "all filters passed", m)


@dataclass
class ExitAction:
    fraction_of_initial: float   # 1.0 or more = sell everything left
    reason: str


def check_exit(*, ret: float, peak_ret: float, ladder_done: int, held_s: float,
               idle_s: float, dev_sold_since_entry: bool, complete: bool,
               cfg: ExitConfig) -> ExitAction | None:
    """`ret`/`peak_ret` are liquidation returns (0.5 = +50%) on the tokens still held."""
    if complete:
        return ExitAction(1.0, "curve completed (migration)")
    if cfg.exit_on_dev_sell and dev_sold_since_entry:
        return ExitAction(1.0, "dev selling")
    if ret <= -cfg.stop_loss_pct / 100:
        return ExitAction(1.0, "stop loss")
    if peak_ret >= cfg.trail_activate_pct / 100 and (1 + ret) <= (1 + peak_ret) * (1 - cfg.trail_pct / 100):
        return ExitAction(1.0, "trailing stop")
    if held_s >= cfg.max_hold_s:
        return ExitAction(1.0, "max hold time")
    if idle_s >= cfg.stale_s:
        return ExitAction(1.0, "no trades (stale)")
    if ladder_done < len(cfg.take_profit):
        level, frac = cfg.take_profit[ladder_done]
        if ret >= level / 100:
            return ExitAction(frac, f"take profit +{level:g}%")
    return None
