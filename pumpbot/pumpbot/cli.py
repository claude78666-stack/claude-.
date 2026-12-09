"""Command line: `python -m pumpbot run | replay | report`."""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import signal
import sqlite3
import sys
import time
from dataclasses import asdict
from pathlib import Path

from .broker import PaperBroker
from .config import load_config, load_smart_wallets, public_dict
from .engine import Engine
from .feed import Recorder, live_events, replay_events
from .journal import Journal

log = logging.getLogger("pumpbot")


def _setup_logging(verbose: bool, logfile: str | None) -> None:
    handlers: list[logging.Handler] = [logging.StreamHandler(sys.stdout)]
    if logfile:
        Path(logfile).parent.mkdir(parents=True, exist_ok=True)
        handlers.append(logging.FileHandler(logfile))
    logging.basicConfig(level=logging.DEBUG if verbose else logging.INFO,
                        format="%(asctime)s %(message)s", datefmt="%H:%M:%S", handlers=handlers)


def _print_summary(s: dict, starting: float) -> None:
    f = s["funnel"]
    print("\n================ PAPER RESULTS ================")
    print(f"events processed     {s['events']:,}  (trades {s['trades_seen']:,})")
    print(f"coins seen           {f['seen']:,}")
    print(f"  passed rug check   {f['rug']:,}")
    print(f"  passed bundle      {f['bundle']:,}")
    print(f"  passed holders     {f['holders']:,}")
    print(f"  passed heat        {f['heat']:,}")
    print(f"  bought             {f['entered']:,}")
    print(f"closed trades        {s['closed_trades']}  win rate {100*s['win_rate']:.0f}%")
    print(f"realized PnL         {s['realized_pnl_sol']:+.4f} SOL")
    print(f"balance              {starting:.4f} -> {s['balance_sol']:.4f} SOL "
          f"({100*(s['balance_sol']/starting-1):+.1f}%)")
    print("================================================")


def _status(engine: Engine) -> None:
    s = engine.summary()
    log.info("STATUS  trades=%s tracking=%d open=%d closed=%d pnl=%+.4f SOL balance=%.4f",
             f"{s['trades_seen']:,}", s["tracked_now"], s["open_positions"], s["closed_trades"],
             s["realized_pnl_sol"], s["balance_sol"])


def _make_engine(cfg, mode: str, source: str, no_db: bool) -> Engine:
    journal = None if no_db else Journal(cfg.db_path, mode, source, public_dict(cfg))
    return Engine(cfg, PaperBroker(cfg.paper), journal, load_smart_wallets(cfg.smart_wallets_file))


async def _run_live(args, cfg) -> None:
    engine = _make_engine(cfg, "live-paper", cfg.feed.rpc_ws_url.split("?")[0], args.no_db)
    rec = Recorder(args.record) if args.record else None
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop.set)
        except NotImplementedError:
            pass

    async def consume():
        async for ev in live_events(cfg.feed.rpc_ws_url, cfg.feed.commitment,
                                    cfg.feed.fallback_ws_urls, cfg.feed.fallback_retry_s):
            if rec:
                rec.write(ev)
            engine.on_event(ev)

    async def clock():
        last_status = time.time()
        while True:
            await asyncio.sleep(1)
            engine.tick(time.time())
            if time.time() - last_status >= args.status_every:
                last_status = time.time()
                _status(engine)

    log.info("PAPER TRADING ONLY. No wallet, no keys, no real orders.")
    tasks = [asyncio.create_task(consume()), asyncio.create_task(clock())]
    waiter = asyncio.create_task(stop.wait())
    timeout = args.duration if args.duration else None
    await asyncio.wait([waiter, *tasks], timeout=timeout, return_when=asyncio.FIRST_COMPLETED)
    for t in (*tasks, waiter):
        t.cancel()
    await asyncio.gather(*tasks, waiter, return_exceptions=True)
    for t in tasks:  # surface a crash instead of hiding it
        if t.done() and not t.cancelled() and t.exception():
            raise t.exception()
    engine.shutdown(time.time())
    if rec:
        rec.close()
        log.info("recorded %d events to %s", rec.count, args.record)
    s = engine.summary()
    if engine.journal:
        engine.journal.finish(s)
    _print_summary(s, cfg.paper.starting_balance_sol)


def cmd_run(args) -> None:
    cfg = load_config(args.config)
    if args.rpc:
        cfg.feed.rpc_ws_url = args.rpc
    asyncio.run(_run_live(args, cfg))


def cmd_replay(args) -> None:
    cfg = load_config(args.config)
    engine = _make_engine(cfg, "replay", args.file, args.no_db)
    for ev in replay_events(args.file):
        engine.on_event(ev)
    engine.shutdown()
    s = engine.summary()
    if engine.journal:
        engine.journal.finish(s)
    _print_summary(s, cfg.paper.starting_balance_sol)


def cmd_report(args) -> None:
    cfg = load_config(args.config)
    db = sqlite3.connect(cfg.db_path)
    run_filter = "" if args.all else "WHERE run_id = (SELECT MAX(id) FROM runs)"
    rows = db.execute(f"SELECT symbol, mint, cost_sol, pnl_sol, pnl_pct, peak_ret, exit_reasons,"
                      f" closed_t - opened_t FROM positions {run_filter} ORDER BY id").fetchall()
    if not rows:
        print("no closed paper trades yet")
        return
    print(f"{'symbol':<12}{'pnl SOL':>10}{'pnl %':>9}{'peak %':>9}{'held s':>8}  exits")
    for sym, _mint, _cost, pnl, pct, peak, reasons, held in rows:
        print(f"{sym[:11]:<12}{pnl:>+10.4f}{pct:>+9.1f}{100*peak:>+9.0f}{held:>8.0f}  "
              f"{', '.join(json.loads(reasons))}")
    pnls = [r[3] for r in rows]
    wins = [p for p in pnls if p > 0]
    print(f"\ntrades {len(pnls)}  wins {len(wins)} ({100*len(wins)/len(pnls):.0f}%)  "
          f"total {sum(pnls):+.4f} SOL  best {max(pnls):+.4f}  worst {min(pnls):+.4f}")


def cmd_tune(args) -> None:
    from .tune import format_results, load_folds, load_grid, run_grid

    cfg = load_config(args.config)
    grid = load_grid(args.grid)
    folds = load_folds(args.files, args.split)
    if not folds:
        sys.exit("no events in the given files")
    n = 1
    for v in grid.values():
        n *= len(v)
    print(f"{n} combinations x {len(folds)} folds ({sum(len(f[1]) for f in folds):,} events)...",
          flush=True)
    t0 = time.time()
    results = run_grid(cfg, grid, folds, args.workers)
    print(format_results(results, [f[0] for f in folds], args.sort, args.top, args.min_trades))
    print(f"done in {time.time() - t0:.0f}s")


def cmd_serve(args) -> None:
    from .server import serve

    asyncio.run(serve(load_config(args.config)))


def cmd_optimize(args) -> None:
    from .optimize import optimize

    report, changed = optimize(args.data_dir, args.grid, args.config or "config.toml",
                               test_hours=args.test_hours, min_trades=args.min_trades,
                               min_train_hours=args.min_train_hours, fold_hours=args.fold_hours,
                               workers=args.workers or None, apply=args.apply,
                               allow_pause=not args.no_pause)
    print(report)
    print("CHANGED" if changed else "UNCHANGED")


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="pumpbot", description="pump.fun paper-trading bot")
    p.add_argument("-c", "--config", help="TOML config file")
    p.add_argument("-v", "--verbose", action="store_true")
    p.add_argument("--log", default="data/pumpbot.log", help="log file ('' to disable)")
    sub = p.add_subparsers(dest="cmd", required=True)

    r = sub.add_parser("run", help="paper trade on the live feed")
    r.add_argument("--rpc", help="Solana RPC websocket URL (overrides config)")
    r.add_argument("--record", help="save events to this .jsonl.gz file for replay")
    r.add_argument("--duration", type=float, default=0, help="stop after N seconds")
    r.add_argument("--status-every", type=float, default=30)
    r.add_argument("--no-db", action="store_true")
    r.set_defaults(func=cmd_run)

    rp = sub.add_parser("replay", help="paper trade on a recorded file (backtest)")
    rp.add_argument("file")
    rp.add_argument("--no-db", action="store_true")
    rp.set_defaults(func=cmd_replay)

    rep = sub.add_parser("report", help="list paper trades from the journal")
    rep.add_argument("--all", action="store_true", help="all runs, not just the latest")
    rep.set_defaults(func=cmd_report)

    tu = sub.add_parser("tune", help="try many settings on recorded data")
    tu.add_argument("files", nargs="+", help="recorded .jsonl.gz files")
    tu.add_argument("-g", "--grid", default="grid.example.toml", help="TOML file with a [grid] table")
    tu.add_argument("--split", type=int, default=3,
                    help="cut each file into N folds by launch time (default 3)")
    tu.add_argument("--sort", choices=["robust", "pnl", "no-luck"], default="robust")
    tu.add_argument("--top", type=int, default=20)
    tu.add_argument("--min-trades", type=int, default=3)
    tu.add_argument("--workers", type=int, default=0, help="processes (default: all CPUs)")
    tu.set_defaults(func=cmd_tune)

    sv = sub.add_parser("serve", help="always-on server mode (paper trading + recording + status page)")
    sv.set_defaults(func=cmd_serve)

    op = sub.add_parser("optimize", help="walk-forward tuning: tune on old data, test on the newest day")
    op.add_argument("data_dir", help="folder with hourly rec-*.jsonl.gz recordings")
    op.add_argument("-g", "--grid", default="grid.optimize.toml")
    op.add_argument("--test-hours", type=int, default=24)
    op.add_argument("--min-trades", type=int, default=10)
    op.add_argument("--min-train-hours", type=int, default=24)
    op.add_argument("--fold-hours", type=int, default=6, help="hours per training slice")
    op.add_argument("--workers", type=int, default=0)
    op.add_argument("--no-pause", action="store_true",
                    help="never pause trading; only switch to settings that win on the unseen day")
    op.add_argument("--apply", action="store_true",
                    help="write the winning settings into the config file (-c, default config.toml)")
    op.set_defaults(func=cmd_optimize)

    args = p.parse_args(argv)
    _setup_logging(args.verbose, args.log or None)
    args.func(args)


if __name__ == "__main__":
    main()
