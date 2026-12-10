"""SQLite journal of paper trades, so results can be reviewed across runs."""

from __future__ import annotations

import json
import sqlite3
import time
from dataclasses import asdict
from pathlib import Path

from .broker import Fill, Position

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
CREATE TABLE IF NOT EXISTS account (
    mode TEXT PRIMARY KEY, start_balance REAL, cash REAL, updated REAL, deposits REAL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS bags (
    mint TEXT, symbol TEXT, tokens REAL, cost_sol REAL, t REAL, value_sol REAL, updated REAL,
    mode TEXT
);
CREATE TABLE IF NOT EXISTS open_positions (
    mint TEXT PRIMARY KEY, run_id INTEGER, data TEXT
);
"""


class Journal:
    def __init__(self, path: str, mode: str, source: str, config: dict):
        self.mode = mode
        self.account = False  # set by open_account(): cash then survives restarts
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(path)
        self.db.executescript(SCHEMA)
        if "deposits" not in [c[1] for c in self.db.execute("PRAGMA table_info(account)")]:
            self.db.execute("ALTER TABLE account ADD COLUMN deposits REAL DEFAULT 0")
        cur = self.db.execute(
            "INSERT INTO runs (started, mode, source, config) VALUES (?,?,?,?)",
            (time.time(), mode, source, json.dumps(config)),
        )
        self.run_id = cur.lastrowid
        self.db.commit()

    def open_account(self, default_start: float) -> tuple[float, float]:
        """Return (start_balance, cash) of the persistent account, creating it once.

        The balance is never reset: a restart or a settings change carries it on,
        just as a real wallet would.
        """
        self.account = True
        row = self.db.execute("SELECT start_balance, cash FROM account WHERE mode=?", (self.mode,)).fetchone()
        if row:
            return row
        # First start with an account: carry on from trades journaled before it existed.
        (prior,) = self.db.execute(
            "SELECT COALESCE(SUM(p.pnl_sol), 0) FROM positions p JOIN runs r ON p.run_id = r.id"
            " WHERE r.mode = ?", (self.mode,)).fetchone()
        self.db.execute("INSERT INTO account (mode, start_balance, cash, updated) VALUES (?,?,?,?)",
                        (self.mode, default_start, default_start + prior, time.time()))
        self.db.commit()
        return default_start, default_start + prior

    def deposits(self) -> float:
        row = self.db.execute("SELECT deposits FROM account WHERE mode=?", (self.mode,)).fetchone()
        return row[0] if row else 0.0

    def deposit(self, amount: float, cash: float) -> None:
        """Record money added after the account ran empty."""
        with self.db:
            self.db.execute("UPDATE account SET deposits = deposits + ?, cash=?, updated=? WHERE mode=?",
                            (amount, cash, time.time(), self.mode))

    def sync(self, p: Position, cash: float) -> None:
        """Save a position after any fill, plus the cash, in one transaction."""
        with self.db:
            if p.is_open:
                self.db.execute("INSERT OR REPLACE INTO open_positions VALUES (?,?,?)",
                                (p.mint, self.run_id, json.dumps(asdict(p))))
            else:
                self._insert_position(p)
                self.db.execute("DELETE FROM open_positions WHERE mint=?", (p.mint,))
            if self.account:
                self.db.execute("UPDATE account SET cash=?, updated=? WHERE mode=?",
                                (cash, time.time(), self.mode))

    def add_bag(self, b: dict) -> None:
        with self.db:
            self.db.execute("INSERT INTO bags VALUES (?,?,?,?,?,?,?,?)",
                            (b["mint"], b["symbol"], b["tokens"], b["cost_sol"], b["t"], b["value_sol"],
                             b["t"], self.mode))

    def bags(self) -> list[dict]:
        rows = self.db.execute("SELECT mint, symbol, tokens, cost_sol, t, value_sol FROM bags WHERE mode=?",
                               (self.mode,)).fetchall()
        return [dict(zip(("mint", "symbol", "tokens", "cost_sol", "t", "value_sol"), r)) for r in rows]

    def update_bag_value(self, mint: str, value_sol: float) -> None:
        with self.db:
            self.db.execute("UPDATE bags SET value_sol=?, updated=? WHERE mint=? AND mode=?",
                            (value_sol, time.time(), mint, self.mode))

    def write_off_leftovers(self, now: float) -> list[Position]:
        """Positions still open from a run that crashed: their tokens can't be sold any more
        (the bot lost track of the coin), so they close at zero. Their cost stays spent."""
        lost = []
        with self.db:
            for (data,) in self.db.execute("SELECT data FROM open_positions WHERE run_id != ?",
                                           (self.run_id,)).fetchall():
                d = json.loads(data)
                d["fills"] = [Fill(**f) for f in d["fills"]]
                d["pending"] = tuple(d["pending"]) if d["pending"] else None
                p = Position(**d)
                if p.tokens_initial > 0:  # an unfilled buy spent nothing
                    p.tokens = 0.0
                    p.closed_t = now
                    p.exit_reasons.append("lost in crash (valued 0)")
                    self._insert_position(p)
                    lost.append(p)
            self.db.execute("DELETE FROM open_positions WHERE run_id != ?", (self.run_id,))
        return lost

    def pnl_since(self, t: float) -> float:
        (v,) = self.db.execute(
            "SELECT COALESCE(SUM(p.pnl_sol), 0) FROM positions p JOIN runs r ON p.run_id = r.id"
            " WHERE r.mode = ? AND p.closed_t >= ?", (self.mode, t)).fetchone()
        return v

    def record_position(self, p: Position) -> None:
        with self.db:
            self._insert_position(p)

    def _insert_position(self, p: Position) -> None:
        self.db.execute(
            "INSERT INTO positions (run_id, mint, symbol, name, decided_t, opened_t, closed_t,"
            " cost_sol, proceeds_sol, pnl_sol, pnl_pct, peak_ret, exit_reasons, entry_metrics, fills)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (self.run_id, p.mint, p.symbol, p.name, p.decided_t, p.opened_t, p.closed_t,
             p.cost_sol, p.proceeds_sol, p.pnl_sol, 100 * p.pnl_sol / p.cost_sol if p.cost_sol else 0,
             p.peak_ret, json.dumps(p.exit_reasons), json.dumps(p.entry_metrics),
             json.dumps([asdict(f) for f in p.fills])),
        )

    def finish(self, summary: dict) -> None:
        self.db.execute("UPDATE runs SET ended=?, summary=? WHERE id=?",
                        (time.time(), json.dumps(summary), self.run_id))
        self.db.commit()
        self.db.close()
