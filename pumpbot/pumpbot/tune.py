"""Parameter search over recorded data, built to resist fooling yourself.

Every setting combination is replayed on several separate slices ("folds")
of the recordings. A setting is only interesting if it makes money on most
folds, not just in total: one lucky coin can carry a total, but it can't
carry every fold.
"""

from __future__ import annotations

import copy
import itertools
import logging
import os
import tomllib
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, is_dataclass

from .broker import PaperBroker
from .config import Config
from .engine import Engine
from .events import CreateEvent, Event
from .feed import replay_events

# Set in the parent before workers fork, so each worker shares the events.
_FOLDS: list[tuple[str, list[Event]]] = []
_BASE: Config | None = None


def load_folds(paths: list[str], split: int) -> list[tuple[str, list[Event]]]:
    """Each file becomes `split` folds by launch time. All of a coin's events go
    to the fold its launch falls in, so no coin is cut in half."""
    folds = []
    for path in paths:
        events = list(replay_events(path))
        if not events:
            continue
        name = os.path.basename(path).split(".")[0]
        if split <= 1:
            folds.append((name, events))
            continue
        t0, t1 = events[0].t, events[-1].t
        width = (t1 - t0) / split or 1
        born: dict[str, int] = {}
        parts: list[list[Event]] = [[] for _ in range(split)]
        for e in events:
            if isinstance(e, CreateEvent):
                born[e.mint] = min(split - 1, int((e.t - t0) / width))
            i = born.get(e.mint)
            if i is not None:
                parts[i].append(e)
        folds += [(f"{name}#{i + 1}", p) for i, p in enumerate(parts) if p]
    return folds


def set_path(cfg: Config, dotted: str, value) -> None:
    obj = cfg
    *parents, leaf = dotted.split(".")
    for p in parents:
        obj = getattr(obj, p)
    if not is_dataclass(obj) or not hasattr(obj, leaf):
        raise ValueError(f"unknown setting: {dotted}")
    cur = getattr(obj, leaf)
    if isinstance(cur, float) and isinstance(value, int):
        value = float(value)
    setattr(obj, leaf, value)


def load_grid(path: str) -> dict[str, list]:
    with open(path, "rb") as fh:
        grid = tomllib.load(fh).get("grid", {})
    if not grid:
        raise ValueError(f"{path} has no [grid] table")
    for k, v in grid.items():
        if not isinstance(v, list) or not v:
            raise ValueError(f"grid value for {k} must be a non-empty list")
        set_path(Config(), k, v[0])  # validates the name
    return grid


@dataclass
class FoldResult:
    pnl: float
    trades: int
    wins: int
    max_drawdown: float


@dataclass
class ComboResult:
    params: dict
    folds: list[FoldResult]

    @property
    def pnl(self) -> float:
        return sum(f.pnl for f in self.folds)

    @property
    def trades(self) -> int:
        return sum(f.trades for f in self.folds)

    @property
    def win_rate(self) -> float:
        return sum(f.wins for f in self.folds) / self.trades if self.trades else 0.0

    @property
    def folds_positive(self) -> int:
        return sum(1 for f in self.folds if f.pnl > 0)

    @property
    def worst_fold(self) -> float:
        return min(f.pnl for f in self.folds)

    @property
    def max_drawdown(self) -> float:
        return max(f.max_drawdown for f in self.folds)

    @property
    def pnl_without_best_trade(self) -> float:
        return self.pnl - self.best_trade

    best_trade: float = 0.0


def _iter_fold(src):
    """A fold is either a list of events or a list of recording paths read in order
    (streamed from disk, so days of data don't have to fit in memory)."""
    if src and isinstance(src[0], str):
        for path in src:
            yield from replay_events(path)
    else:
        yield from src


def _run_combo(params: dict) -> tuple[ComboResult, float]:
    logging.getLogger("pumpbot").setLevel(logging.WARNING)
    cfg = copy.deepcopy(_BASE)
    for k, v in params.items():
        set_path(cfg, k, v)
    folds, best = [], 0.0
    for _name, events in _FOLDS:
        eng = Engine(cfg, PaperBroker(cfg.paper))
        for e in _iter_fold(events):
            eng.on_event(e)
        eng.shutdown()
        bal = peak = cfg.paper.starting_balance_sol
        dd = 0.0
        for p in sorted(eng.closed, key=lambda p: p.closed_t):
            bal += p.pnl_sol
            peak = max(peak, bal)
            dd = max(dd, peak - bal)
            best = max(best, p.pnl_sol)
        folds.append(FoldResult(pnl=sum(p.pnl_sol for p in eng.closed), trades=len(eng.closed),
                                wins=sum(1 for p in eng.closed if p.pnl_sol > 0), max_drawdown=dd))
    return ComboResult(params, folds), best


def run_grid(base: Config, grid: dict[str, list], folds, workers: int | None = None) -> list[ComboResult]:
    global _FOLDS, _BASE
    _FOLDS, _BASE = folds, base
    keys = list(grid)
    combos = [dict(zip(keys, vals)) for vals in itertools.product(*(grid[k] for k in keys))]
    combos.insert(0, {})  # baseline: the base config untouched
    return run_combos(base, combos, folds, workers)


def _init_worker(folds, base) -> None:
    global _FOLDS, _BASE
    _FOLDS, _BASE = folds, base


def run_combos(base: Config, combos: list[dict], folds, workers: int | None = None) -> list[ComboResult]:
    global _FOLDS, _BASE
    _FOLDS, _BASE = folds, base
    workers = workers or min(len(combos), os.cpu_count() or 1)
    if workers <= 1:
        out = [_run_combo(c) for c in combos]
    else:
        # Workers get the data explicitly: on macOS and Windows they start empty ("spawn").
        with ProcessPoolExecutor(max_workers=workers, initializer=_init_worker,
                                 initargs=(folds, base)) as ex:
            out = list(ex.map(_run_combo, combos, chunksize=max(1, len(combos) // (workers * 4))))
    results = []
    for res, best in out:
        res.best_trade = best
        results.append(res)
    return results


SORTS = {
    # most folds positive, then the best worst-case fold, then total
    "robust": lambda r: (r.folds_positive, r.worst_fold, r.pnl),
    "pnl": lambda r: r.pnl,
    "no-luck": lambda r: r.pnl_without_best_trade,
}


def format_results(results: list[ComboResult], fold_names: list[str], sort: str, top: int,
                   min_trades: int) -> str:
    base = results[0]
    keys = list(results[-1].params) if len(results) > 1 else []
    ranked = sorted(results[1:], key=SORTS[sort], reverse=True)
    ranked = [r for r in ranked if r.trades >= min_trades][:top]
    lines = []
    hdr = "".join(f"{k.split('.')[-1][:14]:>15}" for k in keys)
    hdr += f"{'trades':>8}{'win%':>6}{'pnl SOL':>10}{'w/o best':>10}{'folds+':>8}{'worst':>9}{'maxDD':>8}"
    lines.append(hdr)

    def row(r: ComboResult, label: str | None = None) -> str:
        if label:
            s = f"{label:>{15 * len(keys)}}" if keys else ""
        else:
            s = "".join(f"{_fmt(r.params[k]):>15}" for k in keys)
        return (s + f"{r.trades:>8}{100 * r.win_rate:>5.0f}%{r.pnl:>+10.4f}{r.pnl_without_best_trade:>+10.4f}"
                f"{f'{r.folds_positive}/{len(r.folds)}':>8}{r.worst_fold:>+9.4f}{r.max_drawdown:>8.4f}")

    lines.append(row(base, "(base config)"))
    lines.append("-" * len(hdr))
    lines += [row(r) for r in ranked]
    lines.append("")
    lines.append(f"folds: {', '.join(fold_names)}")
    lines.append(f"{len(results) - 1} combinations, sorted by '{sort}'; "
                 f"hidden: fewer than {min_trades} trades.")
    lines.append("'w/o best' = total PnL minus the single best trade. If that's negative, "
                 "the result is one lucky coin, not an edge.")
    return "\n".join(lines)


def _fmt(v) -> str:
    if isinstance(v, float):
        return f"{v:g}"
    if isinstance(v, list):
        return "/".join(str(int(x[0]) if isinstance(x, list) else x) for x in v)[:14]
    return str(v)
