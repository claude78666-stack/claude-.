import base64
import struct

import pytest

from pumpbot import curve
from pumpbot.broker import PaperBroker, Position
from pumpbot.config import Config
from pumpbot.engine import Engine
from pumpbot.events import (CREATE_DISC, TRADE_DISC, CreateEvent, TradeEvent,
                            decode_logs_notification, event_from_dict, event_to_dict)

V_SOL0, V_TOK0 = 30.0, 1_073_000_000.0


# ---------------------------------------------------------------- curve
def test_buy_then_sell_loses_only_fees():
    tok, vs, vt = curve.buy_quote(V_SOL0, V_TOK0, 1.0, 125)
    back, vs2, vt2 = curve.sell_quote(vs, vt, tok, 125)
    assert vs2 == pytest.approx(V_SOL0) and vt2 == pytest.approx(V_TOK0)
    assert back == pytest.approx(1.0 / 1.0125 * (1 - 0.0125))


def test_initial_mcap_and_progress():
    assert curve.mcap_sol(V_SOL0, V_TOK0) == pytest.approx(27.96, abs=0.01)
    assert curve.progress(V_TOK0) == 0
    assert curve.progress(V_TOK0 - curve.INITIAL_REAL_TOK) == 1


# -------------------------------------------------------------- decoding
def _pk(i: int) -> bytes:
    return bytes([i]) * 32


def _logs_msg(*payloads: bytes, err=None, slot=100) -> dict:
    lines = ["Program log: Instruction: Buy"] + [
        "Program data: " + base64.b64encode(p).decode() for p in payloads]
    return {"params": {"result": {"context": {"slot": slot},
                                  "value": {"signature": "sig", "err": err, "logs": lines}}}}


def test_decode_trade_and_create():
    trade = (TRADE_DISC + _pk(1) + struct.pack("<QQ", 2_000_000_000, 5_000_000_000_000) + b"\x01"
             + _pk(2) + struct.pack("<qQQQQ", 0, 32 * 10**9, 1_000 * 10**12, 2 * 10**9, 700 * 10**12)
             + _pk(3) + struct.pack("<QQ", 95, 0) + _pk(4) + struct.pack("<QQ", 30, 0))
    s = lambda x: struct.pack("<I", len(x)) + x  # noqa: E731
    create = (CREATE_DISC + s(b"Coin") + s(b"CN") + s(b"ipfs://x") + _pk(1) + _pk(5) + _pk(6) + _pk(7)
              + struct.pack("<qQQQQ", 0, 1_073 * 10**12, 30 * 10**9, 793 * 10**12, 10**15))
    evs = decode_logs_notification(_logs_msg(create, trade), t=1.0)
    c, t = evs
    assert isinstance(c, CreateEvent) and c.name == "Coin" and c.v_sol == 30 and c.v_tok == 1_073_000_000
    assert c.creator != c.user
    assert isinstance(t, TradeEvent) and t.is_buy and t.sol == 2 and t.tokens == 5_000_000
    assert t.mint == c.mint and t.v_sol == 32 and t.slot == 100
    assert event_from_dict(event_to_dict(t)) == t


def test_failed_tx_and_truncated_logs_ignored():
    assert decode_logs_notification(_logs_msg(TRADE_DISC + b"x" * 10, err={"x": 1}), 0) == []
    bad = {"params": {"result": {"context": {"slot": 1},
                                 "value": {"signature": "s", "err": None, "logs": ["Program data: abc"]}}}}
    assert decode_logs_notification(bad, 0) == []


# --------------------------------------------------------------- engine
class Sim:
    """Drives a fake coin along the real bonding curve."""

    def __init__(self, engine: Engine, mint="MINT", dev="DEV", t0=1_000_000.0, slot0=500):
        self.e, self.mint, self.dev, self.t, self.slot = engine, mint, dev, t0, slot0
        self.vs, self.vt = V_SOL0, V_TOK0
        engine.on_event(CreateEvent(t=t0, slot=slot0, sig="c", mint=mint, name="Test", symbol="TST",
                                    uri="", creator=dev, user=dev, v_sol=self.vs, v_tok=self.vt))

    def buy(self, user, sol, dt=0.5, dslot=3):
        self.t += dt
        self.slot += dslot
        tokens, self.vs, self.vt = curve.buy_quote(self.vs, self.vt, sol, 0)
        self.e.on_event(TradeEvent(t=self.t, slot=self.slot, sig="b", mint=self.mint, is_buy=True,
                                   user=user, sol=sol, tokens=tokens, v_sol=self.vs, v_tok=self.vt,
                                   creator=self.dev))
        return tokens

    def sell(self, user, tokens, dt=0.5):
        self.t += dt
        self.slot += 3
        sol, self.vs, self.vt = curve.sell_quote(self.vs, self.vt, tokens, 0)
        self.e.on_event(TradeEvent(t=self.t, slot=self.slot, sig="s", mint=self.mint, is_buy=False,
                                   user=user, sol=sol, tokens=tokens, v_sol=self.vs, v_tok=self.vt,
                                   creator=self.dev))


def _engine() -> Engine:
    cfg = Config()
    return Engine(cfg, PaperBroker(cfg.paper))


def _warm_up(sim: Sim, n_buyers=20):
    """A quiet first 20s, then accelerating buying from many small wallets."""
    for i in range(6):
        sim.buy(f"early{i}", 0.05, dt=3.5)
    for i in range(n_buyers):
        sim.buy(f"w{i}", 0.35, dt=1.0)


def test_enters_and_takes_profit_on_a_runner():
    eng = _engine()
    sim = Sim(eng)
    sim.buy(sim.dev, 0.5, dt=0, dslot=0)
    _warm_up(sim)
    assert len(eng.positions) == 1, eng.tokens["MINT"].last_reject
    for i in range(60):  # strong run-up
        sim.buy(f"x{i}", 1.0, dt=1.0)
    for i in range(40):  # then a slide
        sim.sell(f"w{i % 20}", 2_000_000, dt=1.0)
    eng.shutdown(sim.t + 1)
    assert len(eng.closed) == 1
    pos = eng.closed[0]
    assert any("take profit" in r for r in pos.exit_reasons)
    assert pos.pnl_sol > 0


def test_exits_when_dev_dumps():
    eng = _engine()
    sim = Sim(eng)
    dev_tokens = sim.buy(sim.dev, 0.5, dt=0, dslot=0)
    _warm_up(sim)
    assert len(eng.positions) == 1
    sim.buy("late", 0.2, dt=2)  # buy lands
    sim.sell(sim.dev, dev_tokens, dt=1)
    sim.buy("late2", 0.01, dt=2)  # next event after our sell latency
    eng.tick(sim.t + 5)
    assert eng.closed and "dev selling" in eng.closed[0].exit_reasons[0]


def test_bundled_launch_is_skipped():
    eng = _engine()
    sim = Sim(eng)
    for i in range(5):  # snipers in the creation slot grab a big share
        sim.buy(f"sniper{i}", 1.5, dt=0, dslot=0)
    _warm_up(sim)
    assert not eng.positions
    assert "bundled" in eng.tokens["MINT"].last_reject


def test_daily_loss_limit_blocks_entries():
    eng = _engine()
    eng.day_pnl["1970-01-12"] = -1.0  # t0=1e6 falls on 1970-01-12 UTC
    sim = Sim(eng)
    sim.buy(sim.dev, 0.5, dt=0, dslot=0)
    _warm_up(sim)
    assert not eng.positions
    assert "daily loss" in eng.tokens["MINT"].last_reject


def test_zero_reserve_events_do_not_corrupt_price():
    eng = _engine()
    sim = Sim(eng)
    sim.buy("a", 0.5)
    good = eng.tokens["MINT"].mcap_sol
    eng.on_event(TradeEvent(t=sim.t + 1, slot=sim.slot + 1, sig="z", mint="MINT", is_buy=False,
                            user="b", sol=0, tokens=0, v_sol=0, v_tok=0, creator="DEV"))
    assert eng.tokens["MINT"].mcap_sol == good


def test_funnel_counts_bundled_launch_as_failing_bundle():
    eng = _engine()
    sim = Sim(eng)
    for i in range(5):
        sim.buy(f"sniper{i}", 1.5, dt=0, dslot=0)
    _warm_up(sim)
    eng.shutdown(sim.t + 1)
    assert eng.funnel["rug"] == 1 and eng.funnel["bundle"] == 0


# ----------------------------------------------------------------- tuning
def test_tune_folds_and_grid(tmp_path):
    import gzip
    import json

    from pumpbot.events import event_to_dict
    from pumpbot.tune import format_results, load_folds, run_grid, set_path

    class Rec:  # collects events instead of feeding an engine
        def __init__(self):
            self.ev = []

        def on_event(self, e):
            self.ev.append(e)

    rec = Rec()
    for k, t0 in enumerate((1_000_000.0, 1_000_600.0)):  # two coins, 10 minutes apart
        sim = Sim(rec, mint=f"M{k}", dev=f"D{k}", t0=t0)
        sim.buy(sim.dev, 0.5, dt=0, dslot=0)
        _warm_up(sim)
        for i in range(30):
            sim.buy(f"x{k}{i}", 1.0, dt=1.0)
    path = tmp_path / "rec.jsonl.gz"
    with gzip.open(path, "wt") as fh:
        for e in sorted(rec.ev, key=lambda e: e.t):
            fh.write(json.dumps(event_to_dict(e)) + "\n")

    folds = load_folds([str(path)], split=2)
    assert [len({e.mint for e in f[1]}) for f in folds] == [1, 1]  # one whole coin per fold

    cfg = Config()
    set_path(cfg, "exit.stop_loss_pct", 30)
    assert cfg.exit.stop_loss_pct == 30.0
    with pytest.raises(ValueError):
        set_path(cfg, "exit.nope", 1)

    res = run_grid(Config(), {"risk.position_size_sol": [0.05, 0.1]}, folds, workers=1)
    assert len(res) == 3 and all(r.trades == 2 for r in res)
    assert res[2].pnl == pytest.approx(2 * res[1].pnl, rel=0.2)  # double size ~ double PnL
    assert "(base config)" in format_results(res, ["a", "b"], "robust", 10, 1)


def test_paper_account_never_resets(tmp_path):
    """Cash survives restarts; a crash can't refund an open position; config can't top it up."""
    from pumpbot.broker import Fill, Position
    from pumpbot.journal import Journal

    db = str(tmp_path / "paper.db")
    j = Journal(db, "server-paper", "test", {})
    assert j.open_account(1.0) == (1.0, 1.0)
    win = Position(1, "M1", "WIN", "w", 0.0, {}, opened_t=1, cost_sol=0.2, tokens_initial=5, proceeds_sol=0.3,
                   closed_t=2, fills=[Fill(1, "buy", 0.2, 5, 1e-8, "entry")])
    j.sync(win, 1.1)
    held = Position(2, "M2", "HELD", "h", 3.0, {}, opened_t=3, cost_sol=0.2, tokens_initial=5, tokens=5,
                    fills=[Fill(3, "buy", 0.2, 5, 1e-8, "entry")])
    j.sync(held, 0.9)  # bought, then the process dies without closing it
    j.db.close()

    j2 = Journal(db, "server-paper", "test", {})
    assert j2.open_account(50.0) == (1.0, 0.9)  # changing the config does not add money
    lost = j2.write_off_leftovers(10.0)
    assert [p.symbol for p in lost] == ["HELD"] and lost[0].pnl_sol == -0.2
    assert j2.write_off_leftovers(11.0) == []
    (total,) = j2.db.execute("SELECT SUM(pnl_sol) FROM positions").fetchone()
    assert abs(1.0 + total - 0.9) < 1e-9  # the books agree with the cash


def test_top_up_only_when_empty(tmp_path):
    from pumpbot.broker import PaperBroker
    from pumpbot.config import Config
    from pumpbot.engine import Engine
    from pumpbot.journal import Journal

    cfg = Config()
    j = Journal(str(tmp_path / "p.db"), "server-paper", "t", {})
    j.open_account(1.0)
    eng = Engine(cfg, PaperBroker(cfg.paper), j)
    eng.top_up_sol = 1.0
    eng.broker.balance = 0.5
    assert eng._risk_blocks(0.0) is None and eng.deposited == 0  # still enough money: no top-up
    eng.broker.balance = 0.05
    eng.positions["X"] = object()  # money tied up in an open trade: not empty yet
    assert eng._risk_blocks(0.0) == "balance too low" and eng.deposited == 0
    eng.positions.clear()
    assert eng._risk_blocks(0.0) is None
    assert eng.broker.balance == 1.05 and eng.deposited == 1.0 and j.deposits() == 1.0


def test_paused_trading_opens_nothing():
    from pumpbot.broker import PaperBroker
    from pumpbot.config import Config
    from pumpbot.engine import Engine

    cfg = Config()
    cfg.risk.trading_enabled = False
    eng = Engine(cfg, PaperBroker(cfg.paper))
    assert eng._risk_blocks(0.0) == "trading paused"


# ------------------------------------------------------------ wallet tracker
def test_copy_engine_follows_known_wallet_and_sells_before_it():
    from pumpbot.copy_engine import CopyEngine, CopySettings, WalletProfile

    cfg = Config()
    cfg.paper.starting_balance_sol = 10.0
    cfg.risk.position_size_sol = 1.0
    eng = CopyEngine(cfg, PaperBroker(cfg.paper), None, {"LEAD": "lead"},
                     CopySettings(min_mcap_sol=0, max_top10_pct=100, max_single_holder_pct=100, min_score=0))
    eng.profiles["LEAD"] = WalletProfile(holds=[60, 60, 60], pnls=[0.5, 0.4, -0.1])
    vs, vt = V_SOL0, V_TOK0
    eng.on_event(CreateEvent(0.0, 1, "s", "M", "Coin", "CN", "", "DEV", "DEV", vs, vt))

    def trade(t, user, sol, buy=True):
        nonlocal vs, vt
        tok, vs, vt = curve.buy_quote(vs, vt, sol, 125) if buy else (0, vs, vt)
        eng.on_event(TradeEvent(t, 2, "s", "M", buy, user, sol, tok, vs, vt, "DEV"))

    for i in range(5):
        trade(1 + i, f"B{i}", 0.2)
    trade(10, "LEAD", 1.0)                 # signal: known wallet with 67% wins buys
    assert "M" in eng.positions and eng.signals == 1
    trade(12, "X", 0.5)                    # our buy lands after latency
    assert eng.positions["M"].tokens > 0
    eng.tick(10 + 0.6 * 60 + 1)            # sell before LEAD's usual 60 s hold
    eng.tick(10 + 0.6 * 60 + 3)
    assert not eng.positions and "usually sells" in str(eng.closed[0].exit_reasons)


def test_copy_engine_skips_unknown_wallet():
    from pumpbot.copy_engine import CopyEngine, CopySettings

    cfg = Config()
    eng = CopyEngine(cfg, PaperBroker(cfg.paper), None, {"LEAD": "lead"}, CopySettings(min_mcap_sol=0))
    eng.on_event(CreateEvent(0.0, 1, "s", "M", "Coin", "CN", "", "DEV", "DEV", V_SOL0, V_TOK0))
    tok, vs, vt = curve.buy_quote(V_SOL0, V_TOK0, 1.0, 125)
    eng.on_event(TradeEvent(5, 2, "s", "M", True, "LEAD", 1.0, tok, vs, vt, "DEV"))
    assert not eng.positions and eng.rejects.get("wallet") == 1


# ------------------------------------------------------------------ moon bag
def _run_pump(eng, bag_pct, peak_mult_sol):
    eng.cfg.exit.moon_bag_pct = bag_pct
    vs, vt = V_SOL0, V_TOK0
    eng.on_event(CreateEvent(0.0, 1, "s", "M", "Coin", "CN", "", "DEV", "DEV", vs, vt))
    pos = Position(id=1, mint="M", symbol="CN", name="Coin", decided_t=0, entry_metrics={})
    pos.pending, pos.pending_at = ("buy", 0.1), 0.0
    eng.positions["M"] = pos
    t = 1.0
    for sol in [0.5] * peak_mult_sol + [-0.5] * (peak_mult_sol + 4):   # pump, then dump
        buy = sol > 0
        if buy:
            tok, vs, vt = curve.buy_quote(vs, vt, sol, 125)
        else:
            sold_sol, vs, vt = curve.sell_quote(vs, vt, 20_000_000, 125)
            tok = 20_000_000
        eng.on_event(TradeEvent(t, 2, "s", "M", buy, f"U{t}", abs(sol), tok, vs, vt, "DEV"))
        t += 1
    return eng


def test_moon_bag_kept_after_take_profit():
    from pumpbot.broker import Position  # noqa: F401
    cfg = Config()
    eng = _run_pump(Engine(cfg, PaperBroker(cfg.paper)), 10.0, 30)
    assert not eng.positions and len(eng.bags) == 1
    p = eng.closed[0]
    assert p.bag_tokens == pytest.approx(0.10 * p.tokens_initial, rel=1e-3)
    assert "moon bag" in p.exit_reasons[-1]


def test_no_moon_bag_without_profit_or_when_off():
    cfg = Config()
    eng = _run_pump(Engine(cfg, PaperBroker(cfg.paper)), 0.0, 30)
    assert not eng.bags and eng.closed[0].bag_tokens == 0
    cfg2 = Config()
    eng2 = _run_pump(Engine(cfg2, PaperBroker(cfg2.paper)), 10.0, 0)   # straight dump: stop loss
    assert not eng2.bags
