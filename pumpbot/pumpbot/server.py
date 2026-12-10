"""Always-on mode for a server (e.g. Render): live paper trading + recording +
a small password-protected web page for status and downloads.

Environment variables:
  PORT            port to listen on (Render sets this)
  PUMPBOT_TOKEN   password for the status page and downloads (required)
  DATA_DIR        where recordings and the journal go (default: data)
  MAX_DATA_GB     delete the oldest recordings above this size (default: 8)
  RPC_WS_URL      optional Solana RPC websocket URL (default: public endpoint)
  HF_TOKEN        optional Hugging Face write token: back up recordings and the
                  trade journal to a private dataset, so restarts lose nothing
  HF_DATASET      dataset repo id for the backup, e.g. yourname/pumpbot-data
"""

from __future__ import annotations

import asyncio
import hmac
import html
import logging
import os
import re
import shutil
import signal
import time
from dataclasses import asdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

from .broker import PaperBroker
from .config import Config, load_smart_wallets, public_dict
from .engine import Engine, _day
from .feed import Recorder, live_events
from .journal import Journal

log = logging.getLogger("pumpbot")

_SAFE_NAME = re.compile(r"^[\w.-]+$")


def cleanup(data_dir: Path, max_bytes: float) -> list[str]:
    """Delete the oldest recordings until the total fits under max_bytes."""
    files = sorted(data_dir.glob("rec-*.jsonl.gz"))
    total = sum(f.stat().st_size for f in data_dir.iterdir() if f.is_file())
    removed = []
    while files[:-1] and total > max_bytes:  # never delete the file being written
        f = files.pop(0)
        total -= f.stat().st_size
        f.unlink()
        removed.append(f.name)
    return removed


class DatasetSync:
    """Copies finished hourly recordings and the journal to a private HF dataset."""

    def __init__(self, data_dir: Path, token: str, repo: str):
        from huggingface_hub import HfApi

        self.api = HfApi(token=token)
        self.repo = repo
        self.data_dir = data_dir
        self.uploaded: set[str] = set()
        self.last_ok = 0.0
        self.last_error = ""

    def start(self) -> None:
        """Create the dataset if needed and restore the journal from it."""
        self.api.create_repo(self.repo, repo_type="dataset", private=True, exist_ok=True)
        files = self.api.list_repo_files(self.repo, repo_type="dataset")
        self.uploaded = {f.split("/")[-1] for f in files if f.startswith("recordings/")}
        db = self.data_dir / "paper.db"
        if "paper.db" in files and not db.exists():
            from huggingface_hub import hf_hub_download

            got = hf_hub_download(self.repo, "paper.db", repo_type="dataset", local_dir=self.data_dir)
            log.info("restored trade journal from %s (%s)", self.repo, got)

    def sync(self, current: str) -> list[str]:
        done = []
        for f in sorted(self.data_dir.glob("rec-*.jsonl.gz")):
            if f.name == Path(current).name or f.name in self.uploaded:
                continue
            self.api.upload_file(path_or_fileobj=str(f), path_in_repo=f"recordings/{f.name}",
                                 repo_id=self.repo, repo_type="dataset",
                                 commit_message=f"add {f.name}")
            self.uploaded.add(f.name)
            done.append(f.name)
        db = self.data_dir / "paper.db"
        if db.exists():
            self.api.upload_file(path_or_fileobj=str(db), path_in_repo="paper.db", repo_id=self.repo,
                                 repo_type="dataset", commit_message="update trade journal")
        self.last_ok = time.time()
        return done


class StatusServer:
    def __init__(self, engine: Engine, recorder: Recorder, data_dir: Path, token: str,
                 backup: "DatasetSync | None" = None):
        self.engine, self.recorder, self.data_dir, self.token = engine, recorder, data_dir, token
        self.backup = backup
        self.prior = (0, 0.0)  # trades and PnL from before the last restart
        self.started = time.time()

    def _authorized(self, query: dict, headers: dict) -> bool:
        if not self.token:
            return False
        given = query.get("token", [""])[0]
        auth = headers.get("authorization", "")
        if auth.lower().startswith("bearer "):
            given = auth[7:].strip()
        return hmac.compare_digest(given.encode(), self.token.encode())

    async def handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            req = await asyncio.wait_for(reader.readline(), 10)
            parts = req.decode("latin-1").split()
            headers = {}
            while True:
                line = await asyncio.wait_for(reader.readline(), 10)
                if line in (b"\r\n", b"\n", b""):
                    break
                k, _, v = line.decode("latin-1").partition(":")
                headers[k.strip().lower()] = v.strip()
            if len(parts) < 2 or parts[0] not in ("GET", "HEAD"):
                return await self._send(writer, 405, b"method not allowed")
            url = urlsplit(parts[1])
            query = parse_qs(url.query)
            if url.path == "/health":
                return await self._send(writer, 200, b"ok")
            if not self._authorized(query, headers):
                return await self._send(writer, 401, b"add ?token=YOUR_PUMPBOT_TOKEN to the URL")
            if url.path == "/":
                body = self.status_page(query.get("token", [""])[0]).encode()
                return await self._send(writer, 200, body, "text/html; charset=utf-8")
            if url.path.startswith("/files/"):
                return await self._send_file(writer, url.path[7:])
            return await self._send(writer, 404, b"not found")
        except (asyncio.TimeoutError, ConnectionError):
            pass
        finally:
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:
                pass

    async def _send(self, writer, code: int, body: bytes, ctype: str = "text/plain") -> None:
        reason = {200: "OK", 401: "Unauthorized", 404: "Not Found", 405: "Method Not Allowed"}[code]
        writer.write(f"HTTP/1.1 {code} {reason}\r\nContent-Type: {ctype}\r\n"
                     f"Content-Length: {len(body)}\r\nCache-Control: no-store\r\n"
                     f"Connection: close\r\n\r\n".encode() + body)
        await writer.drain()

    async def _send_file(self, writer, name: str) -> None:
        path = self.data_dir / name
        if not _SAFE_NAME.match(name) or not path.is_file():
            return await self._send(writer, 404, b"not found")
        if name == Path(self.recorder.path).name:
            self.recorder.fh.flush()
            self.recorder.fh.buffer.flush()
        size = path.stat().st_size
        writer.write(f"HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\n"
                     f"Content-Disposition: attachment; filename=\"{name}\"\r\n"
                     f"Content-Length: {size}\r\nConnection: close\r\n\r\n".encode())
        with open(path, "rb") as fh:
            sent = 0
            while sent < size:
                chunk = fh.read(min(1 << 16, size - sent))
                if not chunk:
                    break
                writer.write(chunk)
                sent += len(chunk)
                await writer.drain()

    def status_page(self, token: str) -> str:
        e = self.engine
        s = e.summary()
        f = s["funnel"]
        start = e.cfg.paper.starting_balance_sol
        up_h = (time.time() - self.started) / 3600
        esc = html.escape
        tok = quote(token)
        rows = "".join(
            f"<tr><td>{esc(p.symbol[:14])}</td><td>{datetime.fromtimestamp(p.opened_t, timezone.utc):%m-%d %H:%M}</td>"
            f"<td>{p.pnl_sol:+.4f}</td><td>{100 * p.pnl_sol / p.cost_sol:+.0f}%</td>"
            f"<td>{esc(', '.join(p.exit_reasons))}</td></tr>"
            for p in reversed(e.closed[-25:]))
        open_rows = "".join(
            f"<tr><td>{esc(p.symbol[:14])}</td><td>{'pending' if p.tokens == 0 else f'{100 * e.broker.ret(p, e.tokens[m]):+.0f}%'}</td></tr>"
            for m, p in e.positions.items() if m in e.tokens)
        files = sorted(self.data_dir.iterdir()) if self.data_dir.exists() else []
        file_rows = "".join(
            f"<tr><td><a href='/files/{quote(p.name)}?token={tok}'>{esc(p.name)}</a></td>"
            f"<td>{p.stat().st_size / 1e6:.1f} MB</td></tr>" for p in files if p.is_file())
        disk = shutil.disk_usage(self.data_dir)
        if self.backup:
            b = self.backup
            when = (f"last backup {(time.time() - b.last_ok) / 60:.0f} min ago" if b.last_ok
                    else "no backup yet")
            err = f" <b>Last error:</b> {esc(b.last_error)}" if b.last_error else ""
            backup_html = (f"<p>Backup: private dataset <code>{esc(b.repo)}</code>, "
                           f"{len(b.uploaded)} hourly files, {when}.{err}</p>")
        else:
            backup_html = ("<p class='note'>Backup off: recordings are lost if the server restarts. "
                           "Set HF_TOKEN and HF_DATASET to keep them.</p>")
        return f"""<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="60">
<title>pumpbot</title><style>
body{{font:14px/1.5 system-ui,sans-serif;max-width:860px;margin:2em auto;padding:0 1em;color:#222}}
table{{border-collapse:collapse;margin:.5em 0 1.5em}}td,th{{padding:3px 10px;border-bottom:1px solid #ddd;text-align:left}}
.big{{font-size:1.6em;font-weight:600}}.note{{color:#666}}</style></head><body>
<h1>pumpbot: paper trading</h1>
{"<p><b>Buying is PAUSED</b>: no settings have proven profitable on an unseen day yet. The bot keeps recording; the daily optimizer resumes buying when a setting passes.</p>" if not e.cfg.risk.trading_enabled else ""}
<p class="note">Simulation only. No wallet, no real orders. Up {up_h:.1f} h. Refreshes every minute.</p>
<p class="big">{s['balance_sol']:.4f} SOL now. Put in: {start + e.deposited:.4f} SOL
(start {start:.2f} + {e.deposited:.2f} added when it ran empty).
Profit: {s['balance_sol'] - start - e.deposited:+.4f} SOL ({100 * (s['balance_sol'] / (start + e.deposited) - 1):+.1f}%)</p>
<p>All time: {self.prior[0] + s['closed_trades']} trades, {self.prior[1] + s['realized_pnl_sol']:+.4f} SOL.
Since last restart: {s['closed_trades']} closed trades, win rate {100 * s['win_rate']:.0f}%, realized {s['realized_pnl_sol']:+.4f} SOL.
{s['trades_seen']:,} on-chain trades processed.</p>
<h3>Filter funnel</h3><table>
<tr><td>coins seen</td><td>{f['seen']:,}</td></tr><tr><td>passed rug</td><td>{f['rug']:,}</td></tr>
<tr><td>passed bundle</td><td>{f['bundle']:,}</td></tr><tr><td>passed holders</td><td>{f['holders']:,}</td></tr>
<tr><td>passed heat</td><td>{f['heat']:,}</td></tr><tr><td>bought</td><td>{f['entered']:,}</td></tr></table>
<h3>Open positions</h3><table><tr><th>coin</th><th>now</th></tr>{open_rows or '<tr><td>none</td></tr>'}</table>
<h3>Last 25 closed trades</h3><table><tr><th>coin</th><th>opened (UTC)</th><th>PnL SOL</th><th>%</th><th>exits</th></tr>
{rows or '<tr><td>none yet</td></tr>'}</table>
<h3>Files</h3><p class="note">Download recordings, then on your computer:
<code>python -m pumpbot tune rec-*.jsonl.gz</code>. Disk: {disk.used / 1e9:.1f} of {disk.total / 1e9:.1f} GB used.</p>
{backup_html}<table>{file_rows}</table></body></html>"""


async def serve(cfg: Config) -> None:
    data_dir = Path(os.environ.get("DATA_DIR", "data"))
    data_dir.mkdir(parents=True, exist_ok=True)
    token = os.environ.get("PUMPBOT_TOKEN", "")
    if not token:
        log.warning("PUMPBOT_TOKEN is not set: the status page and downloads are disabled")
    max_bytes = float(os.environ.get("MAX_DATA_GB", "8")) * 1e9
    if os.environ.get("RPC_WS_URL"):
        cfg.feed.rpc_ws_url = os.environ["RPC_WS_URL"]
    cfg.db_path = str(data_dir / "paper.db")

    backup = None
    if os.environ.get("HF_TOKEN") and os.environ.get("HF_DATASET"):
        try:
            backup = DatasetSync(data_dir, os.environ["HF_TOKEN"], os.environ["HF_DATASET"])
            await asyncio.to_thread(backup.start)
            log.info("backing up to dataset %s", backup.repo)
        except Exception as exc:
            log.warning("dataset backup disabled: %s", exc)
            backup = None

    journal = Journal(cfg.db_path, "server-paper", cfg.feed.rpc_ws_url.split("?")[0], public_dict(cfg))
    # The paper account is never reset: cash carries across restarts and settings changes,
    # like a real wallet. A later change to starting_balance_sol in the config is ignored.
    start, cash = journal.open_account(cfg.paper.starting_balance_sol)
    cfg.paper.starting_balance_sol = start
    broker = PaperBroker(cfg.paper)
    broker.balance = cash
    for p in journal.write_off_leftovers(time.time()):
        log.warning("LOST    %-10s still open when the bot stopped: written off, %+.4f SOL",
                    p.symbol[:10], p.pnl_sol)
    engine = Engine(cfg, broker, journal, load_smart_wallets(cfg.smart_wallets_file))
    # Only when the money is gone (nothing open, too little to trade) is 1 SOL added.
    engine.top_up_sol = float(os.environ.get("TOP_UP_SOL", "1"))
    engine.deposited = journal.deposits()
    # Restarts must not reset the daily loss limit either.
    now = time.time()
    engine.day_pnl[_day(now)] += journal.pnl_since(now - now % 86400)
    prior_pnl, prior_n = journal.db.execute(
        "SELECT COALESCE(SUM(p.pnl_sol), 0), COUNT(*) FROM positions p JOIN runs r ON p.run_id = r.id"
        " WHERE r.mode = 'server-paper' AND r.id != ?", (journal.run_id,)).fetchone()
    log.info("paper balance %.4f SOL (started at %.4f, %d earlier trades)", cash, start, prior_n)
    # Wallet tracker / copy strategy: a second, separate 10 SOL paper wallet (paper_copy.db).
    copy = None
    if os.environ.get("COPY_WALLETS") and os.path.exists(os.environ["COPY_WALLETS"]):
        import copy as _copy
        from .copy_engine import CopyEngine, load_wallets
        ccfg = _copy.deepcopy(cfg)
        ccfg.db_path = str(data_dir / "paper_copy.db")
        cjournal = Journal(ccfg.db_path, "server-copy", "copy:" + os.environ["COPY_WALLETS"], public_dict(ccfg))
        cstart, ccash = cjournal.open_account(10.0)
        cbroker = PaperBroker(ccfg.paper)
        cbroker.balance = ccash
        for p in cjournal.write_off_leftovers(time.time()):
            log.warning("COPY LOST %-10s still open when the bot stopped: %+.4f SOL", p.symbol[:10], p.pnl_sol)
        copy = CopyEngine(ccfg, cbroker, cjournal, load_wallets(os.environ["COPY_WALLETS"]),
                          profile_path=str(data_dir / "wallet_profile.json"))
        copy.top_up_sol = float(os.environ.get("TOP_UP_SOL", "1"))
        copy.deposited = cjournal.deposits()
        log.info("wallet tracker on: %d wallets, copy balance %.4f SOL, %d wallet profiles",
                 len(copy.leaders), ccash, len(copy.profiles))
    recorder = Recorder(str(data_dir / "rec-{date}_{hour}.jsonl.gz"))
    status = StatusServer(engine, recorder, data_dir, token, backup)
    status.prior = (prior_n, prior_pnl)
    server = await asyncio.start_server(status.handle, "0.0.0.0", int(os.environ.get("PORT", "10000")))
    log.info("PAPER TRADING ONLY. Status page on port %s", os.environ.get("PORT", "10000"))

    async def consume():
        async for ev in live_events(cfg.feed.rpc_ws_url, cfg.feed.commitment,
                                    cfg.feed.fallback_ws_urls, cfg.feed.fallback_retry_s):
            recorder.write(ev)
            engine.on_event(ev)
            if copy is not None:
                try:
                    copy.on_event(ev)
                except Exception:
                    log.exception("copy engine error (main bot unaffected)")

    async def clock():
        last_status = last_clean = last_backup = last_bags = 0.0
        while True:
            await asyncio.sleep(1)
            now = time.time()
            engine.tick(now)
            if copy is not None:
                try:
                    copy.tick(now)
                except Exception:
                    log.exception("copy engine tick error")
            if copy is not None and now - last_status >= 300:
                c = copy.summary()
                log.info("COPY    STATUS signals=%d closed=%d pnl=%+.4f balance=%.4f",
                         copy.signals, c["closed_trades"], c["realized_pnl_sol"], c["balance_sol"])
                copy.save_profiles()
            if now - last_status >= 300:
                last_status = now
                s = engine.summary()
                log.info("STATUS  trades=%s closed=%d pnl=%+.4f balance=%.4f recorded=%d",
                         f"{s['trades_seen']:,}", s["closed_trades"], s["realized_pnl_sol"],
                         s["balance_sol"], recorder.count)
            if now - last_bags >= 600 and cfg.exit.moon_bag_pct > 0:
                last_bags = now
                try:
                    from .bags import value_bags
                    bags = await asyncio.to_thread(value_bags, journal.bags(), engine)
                    for b in bags:
                        journal.update_bag_value(b["mint"], b["value_sol"])
                    if bags:
                        best = max(bags, key=lambda b: b["value_sol"] / max(b["cost_sol"], 1e-9))
                        log.info("BAGS    %d moon bags cost %.3f SOL, worth %.3f SOL now (best %s %.1fx)",
                                 len(bags), sum(b["cost_sol"] for b in bags), sum(b["value_sol"] for b in bags),
                                 best["symbol"], best["value_sol"] / max(best["cost_sol"], 1e-9))
                except Exception as exc:
                    log.warning("bag valuation failed: %s", exc)
            if backup and now - last_backup >= 600:
                last_backup = now
                try:
                    for name in await asyncio.to_thread(backup.sync, recorder.path):
                        log.info("backed up %s", name)
                    backup.last_error = ""
                except Exception as exc:
                    backup.last_error = str(exc)[:200]
                    log.warning("backup failed: %s", exc)
            if now - last_clean >= 3600:
                last_clean = now
                for name in cleanup(data_dir, max_bytes):
                    log.info("deleted old recording %s (disk limit)", name)

    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, stop.set)
    async with server:
        tasks = [asyncio.create_task(c) for c in (consume(), clock(), server.serve_forever())]
        stopper = asyncio.create_task(stop.wait())
        done, _ = await asyncio.wait([*tasks, stopper], return_when=asyncio.FIRST_COMPLETED)
        for t in tasks:
            t.cancel()
        # Sell what is still open at the current price, so nothing is lost or refunded.
        engine.shutdown(time.time())
        if copy is not None:
            copy.shutdown(time.time())
            copy.save_profiles()
            copy.journal.finish(copy.summary())
        recorder.close()  # finish the gzip stream so the hour stays readable
        journal.finish(engine.summary())
        log.info("stopped; paper balance %.4f SOL", engine.broker.balance)
        for t in done:
            if t is not stopper and t.exception():
                raise t.exception()
