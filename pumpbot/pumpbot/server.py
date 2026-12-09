"""Always-on mode for a server (e.g. Render): live paper trading + recording +
a small password-protected web page for status and downloads.

Environment variables:
  PORT            port to listen on (Render sets this)
  PUMPBOT_TOKEN   password for the status page and downloads (required)
  DATA_DIR        where recordings and the journal go (default: data)
  MAX_DATA_GB     delete the oldest recordings above this size (default: 8)
  RPC_WS_URL      optional Solana RPC websocket URL (default: public endpoint)
"""

from __future__ import annotations

import asyncio
import hmac
import html
import logging
import os
import re
import shutil
import time
from dataclasses import asdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

from .broker import PaperBroker
from .config import Config, load_smart_wallets
from .engine import Engine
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


class StatusServer:
    def __init__(self, engine: Engine, recorder: Recorder, data_dir: Path, token: str):
        self.engine, self.recorder, self.data_dir, self.token = engine, recorder, data_dir, token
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
        return f"""<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="60">
<title>pumpbot</title><style>
body{{font:14px/1.5 system-ui,sans-serif;max-width:860px;margin:2em auto;padding:0 1em;color:#222}}
table{{border-collapse:collapse;margin:.5em 0 1.5em}}td,th{{padding:3px 10px;border-bottom:1px solid #ddd;text-align:left}}
.big{{font-size:1.6em;font-weight:600}}.note{{color:#666}}</style></head><body>
<h1>pumpbot: paper trading</h1>
<p class="note">Simulation only. No wallet, no real orders. Up {up_h:.1f} h. Refreshes every minute.</p>
<p class="big">{start:.4f} → {s['balance_sol']:.4f} SOL ({100 * (s['balance_sol'] / start - 1):+.1f}%)</p>
<p>{s['closed_trades']} closed trades, win rate {100 * s['win_rate']:.0f}%, realized {s['realized_pnl_sol']:+.4f} SOL.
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
<table>{file_rows}</table></body></html>"""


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

    journal = Journal(cfg.db_path, "server-paper", cfg.feed.rpc_ws_url.split("?")[0], asdict(cfg))
    engine = Engine(cfg, PaperBroker(cfg.paper), journal, load_smart_wallets(cfg.smart_wallets_file))
    recorder = Recorder(str(data_dir / "rec-{date}.jsonl.gz"))
    status = StatusServer(engine, recorder, data_dir, token)
    server = await asyncio.start_server(status.handle, "0.0.0.0", int(os.environ.get("PORT", "10000")))
    log.info("PAPER TRADING ONLY. Status page on port %s", os.environ.get("PORT", "10000"))

    async def consume():
        async for ev in live_events(cfg.feed.rpc_ws_url, cfg.feed.commitment):
            recorder.write(ev)
            engine.on_event(ev)

    async def clock():
        last_status = last_clean = 0.0
        while True:
            await asyncio.sleep(1)
            now = time.time()
            engine.tick(now)
            if now - last_status >= 300:
                last_status = now
                s = engine.summary()
                log.info("STATUS  trades=%s closed=%d pnl=%+.4f balance=%.4f recorded=%d",
                         f"{s['trades_seen']:,}", s["closed_trades"], s["realized_pnl_sol"],
                         s["balance_sol"], recorder.count)
            if now - last_clean >= 3600:
                last_clean = now
                for name in cleanup(data_dir, max_bytes):
                    log.info("deleted old recording %s (disk limit)", name)

    async with server:
        await asyncio.gather(consume(), clock(), server.serve_forever())
