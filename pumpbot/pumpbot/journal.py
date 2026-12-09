"""SQLite journal of paper trades, so results can be reviewed across runs."""

from __future__ import annotations

import json
import sqlite3
import time
from dataclasses import asdict
from pathlib import Path

from .broker import Position

SCHEMA = """
CREATE TABLE IF NOT EXISTS runs (
    id INTEGER PRIMARY KEY, started REAL, mode TEXT, source TEXT, config TEXT,
    ended REAL, summary TEXT
);
CREATE TABLE IF NOT EXISTS positions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, run_id INTEGER, mint TEXT, symbol TEXT, name TEXT,
    decided_t REAL, opened_t REAL, closed_t REAL, cost_sol REAL, proceeds_sol REAL,
    pnl_sol REAL, pnl_pct REAL, peak_ret REAL, exit_reasons TEXT, entry_metrics TEXT, fills TEXT
);
"""


class Journal:
    def __init__(self, path: str, mode: str, source: str, config: dict):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path)
        self.db.executescript(SCHEMA)
        cur = self.db.execute(
            "INSERT INTO runs (started, mode, source, config) VALUES (?,?,?,?)",
            (time.time(), mode, source, json.dumps(config)),
        )
        self.run_id = cur.lastrowid
        self.db.commit()

    def record_position(self, p: Position) -> None:
        self.db.execute(
            "INSERT INTO positions (run_id, mint, symbol, name, decided_t, opened_t, closed_t,"
            " cost_sol, proceeds_sol, pnl_sol, pnl_pct, peak_ret, exit_reasons, entry_metrics, fills)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (self.run_id, p.mint, p.symbol, p.name, p.decided_t, p.opened_t, p.closed_t,
             p.cost_sol, p.proceeds_sol, p.pnl_sol, 100 * p.pnl_sol / p.cost_sol if p.cost_sol else 0,
             p.peak_ret, json.dumps(p.exit_reasons), json.dumps(p.entry_metrics),
             json.dumps([asdict(f) for f in p.fills])),
        )
        self.db.commit()

    def finish(self, summary: dict) -> None:
        self.db.execute("UPDATE runs SET ended=?, summary=? WHERE id=?",
                        (time.time(), json.dumps(summary), self.run_id))
        self.db.commit()
        self.db.close()
