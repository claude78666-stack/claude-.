"""Walk-forward optimizer: tune on older recordings, check on the newest day.

New settings are adopted only if they
  1. hold up on the training data (enough trades, most training folds
     profitable, still profitable without their single best trade), and
  2. make money on the most recent day, which tuning never saw, and beat the
     current settings on that same day.
Otherwise the current settings stay. This is what keeps "most profitable"
from turning into "most overfitted".
"""

from __future__ import annotations

import json
import math
import time
import tomllib
from pathlib import Path

from .config import load_config
from .tune import ComboResult, load_grid, run_combos, run_grid, set_path


def _chunks(items: list, n: int) -> list[list]:
    return [items[i:i + n] for i in range(0, len(items), n)]


def _toml_value(v) -> str:
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return repr(v)
    if isinstance(v, str):
        return json.dumps(v)
    if isinstance(v, list):
        return "[" + ", ".join(_toml_value(x) for x in v) + "]"
    raise TypeError(f"can't write {v!r} to TOML")


def write_config(path: Path, current: dict, params: dict) -> None:
    """Merge dotted `params` into the config file's tables and write it back."""
    data = {k: (dict(v) if isinstance(v, dict) else v) for k, v in current.items()}
    for dotted, val in params.items():
        section, key = dotted.split(".", 1)
        data.setdefault(section, {})[key] = val
    lines = ["# Written by `pumpbot optimize`. Hand edits are kept unless a tuned key overrides them.", ""]
    lines += [f"{k} = {_toml_value(v)}" for k, v in data.items() if not isinstance(v, dict)]
    for section, table in data.items():
        if isinstance(table, dict):
            lines += ["", f"[{section}]"] + [f"{k} = {_toml_value(v)}" for k, v in table.items()]
    tmp = path.with_suffix(".tmp")
    tmp.write_text("\n".join(lines) + "\n")
    tmp.replace(path)


def _line(label: str, r: ComboResult) -> str:
    return (f"{label:<34} trades {r.trades:>4}  win {100 * r.win_rate:>3.0f}%  pnl {r.pnl:+.4f}  "
            f"w/o best {r.pnl_without_best_trade:+.4f}  folds+ {r.folds_positive}/{len(r.folds)}")


def optimize(data_dir: str, grid_path: str, config_path: str, *, test_hours: int = 24,
             fold_hours: int = 6, min_train_hours: int = 24, max_train_hours: int = 72,
             min_trades: int = 10, workers: int | None = None, apply: bool = False,
             allow_pause: bool = True) -> tuple[str, bool]:
    out: list[str] = []
    files = sorted(str(p) for p in Path(data_dir).glob("rec-*.jsonl.gz"))[:-1]  # newest is being written
    if len(files) < min_train_hours + test_hours:
        return (f"not enough data yet: {len(files)} finished hourly files, need "
                f"{min_train_hours + test_hours} ({min_train_hours}h to tune + {test_hours}h to test)."), False
    test = files[-test_hours:]
    train = files[:-test_hours][-max_train_hours:]
    train_folds = [(Path(c[0]).name[4:17], c) for c in _chunks(train, fold_hours)]
    test_folds = [(Path(c[0]).name[4:17], c) for c in _chunks(test, fold_hours)]

    cfg_file = Path(config_path)
    current_raw = tomllib.loads(cfg_file.read_text()) if cfg_file.exists() else {}
    base = load_config(config_path if cfg_file.exists() else None)
    was_paused = not base.risk.trading_enabled
    base.risk.trading_enabled = True  # judge the settings as if they were trading
    grid = load_grid(grid_path)
    t0 = time.time()
    out.append(f"train: {len(train)}h in {len(train_folds)} folds, test: {len(test)}h (unseen), "
               f"{math.prod(len(v) for v in grid.values())} combinations")

    res = run_grid(base, grid, train_folds, workers)
    need_folds = math.ceil(0.6 * len(train_folds))
    passing = [r for r in res[1:] if r.trades >= min_trades and r.pnl_without_best_trade > 0
               and r.folds_positive >= need_folds]
    passing.sort(key=lambda r: (r.folds_positive, r.worst_fold, r.pnl), reverse=True)
    out.append(_line("current settings (train)", res[0]))
    out.append(f"{len(passing)} of {len(res) - 1} combinations pass the training bar "
               f"(>= {min_trades} trades, >= {need_folds}/{len(train_folds)} folds positive, "
               f"profitable without best trade)")

    changed = False
    chosen: ComboResult | None = None
    cur_test = None
    if passing:
        cands = passing[:5]
        tested = run_combos(base, [{}] + [c.params for c in cands], test_folds, workers)
        cur_test, cand_test = tested[0], tested[1:]
        out.append(_line("current settings (TEST)", cur_test))
        for c, t in zip(cands, cand_test):
            out.append(_line("candidate (TEST)", t) + f"  {c.params}")
        good = [(t, c) for t, c in zip(cand_test, cands)
                if t.pnl > 0 and t.pnl > cur_test.pnl and t.trades >= 2 and t.pnl_without_best_trade > 0]
        if good:
            t, c = max(good, key=lambda tc: tc[0].pnl)
            chosen = t
            new_cfg = load_config(config_path if cfg_file.exists() else None)
            for k, v in c.params.items():
                set_path(new_cfg, k, v)  # validates values before writing
            if apply:
                write_config(cfg_file, current_raw, {**c.params, "risk.trading_enabled": True})
                changed = True
            out.append(f"{'APPLIED' if apply else 'WOULD APPLY'}: {c.params}"
                       + (" and RESUMED trading" if was_paused else ""))
    paused = False
    if not chosen:
        if cur_test is None:
            cur_test = run_combos(base, [{}], test_folds, workers)[0]
            out.append(_line("current settings (TEST)", cur_test))
        if cur_test.pnl <= 0 and not allow_pause:
            out.append("KEPT current settings (they lost on the unseen day, but pausing is off: "
                       "trading continues).")
            if apply and was_paused:
                write_config(cfg_file, current_raw, {"risk.trading_enabled": True})
                changed = True
        elif cur_test.pnl <= 0:
            # Nothing proven to make money: stop buying, keep recording, retry tomorrow.
            paused = True
            if apply and not was_paused:
                write_config(cfg_file, current_raw, {"risk.trading_enabled": False})
                changed = True
            out.append("PAUSED trading: the current settings lost money on the unseen day and no "
                       "candidate proved profitable. Recording continues; retried every day.")
        else:
            if apply and was_paused:
                write_config(cfg_file, current_raw, {"risk.trading_enabled": True})
                changed = True
            out.append("KEPT current settings" + (" and RESUMED trading" if was_paused else "")
                       + ": they made money on the unseen day; no candidate did better.")

    log = {"t": time.time(), "train_hours": len(train), "test_hours": len(test),
           "passing": len(passing), "changed": changed, "paused": paused,
           "chosen": chosen.params if chosen else None,
           "chosen_test_pnl": chosen.pnl if chosen else None,
           "current_test_pnl": cur_test.pnl if cur_test else None}
    with open(Path(data_dir) / "optimize_log.jsonl", "a") as fh:
        fh.write(json.dumps(log) + "\n")
    out.append(f"done in {time.time() - t0:.0f}s")
    return "\n".join(out), changed
