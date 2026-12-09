"""Event sources: the live Solana RPC log stream, and recorded files for replay."""

from __future__ import annotations

import asyncio
import gzip
import zlib
import json
import logging
import os
import time
from datetime import datetime, timezone
from typing import AsyncIterator, Iterator

import websockets

from .events import (PUMP_PROGRAM, CreateEvent, Event, TradeEvent, decode_logs_notification,
                     event_from_dict, event_to_dict)

log = logging.getLogger("pumpbot.feed")


async def live_events(rpc_ws_url: str, commitment: str = "confirmed",
                      fallbacks: list | None = None, retry_primary_s: float = 1800.0) -> AsyncIterator[Event]:
    """Yield pump.fun events forever, reconnecting with backoff when the socket drops.

    After 3 failures in a row on one URL, moves to the next in `fallbacks`; while on a
    fallback, goes back to the main URL every `retry_primary_s`.
    """
    urls = [rpc_ws_url] + [u for u in (fallbacks or []) if u and u != rpc_ws_url]
    idx = 0
    fails = 0
    since_fallback = 0.0
    backoff = 1.0
    sub = {"jsonrpc": "2.0", "id": 1, "method": "logsSubscribe",
           "params": [{"mentions": [PUMP_PROGRAM]}, {"commitment": commitment}]}
    while True:
        url = urls[idx]
        connected = 0.0
        try:
            async with websockets.connect(url, open_timeout=20, ping_interval=20,
                                          max_size=2**24) as ws:
                await ws.send(json.dumps(sub))
                ack = json.loads(await asyncio.wait_for(ws.recv(), 20))
                if "error" in ack:
                    raise RuntimeError(f"subscribe failed: {ack['error']}")
                log.info("connected to %s", url.split("?")[0])
                backoff = 1.0
                connected = time.time()
                async for raw in ws:
                    now = time.time()
                    for ev in decode_logs_notification(json.loads(raw), now):
                        yield ev
                    if idx and now - since_fallback > retry_primary_s:
                        log.info("trying the main feed again")
                        idx, fails = 0, 0
                        break
                if time.time() - connected > 60:
                    fails = 0
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # network errors, server disconnects, rejected keys
            if connected and time.time() - connected > 60:
                fails = 0  # a long healthy session; this is an ordinary drop
            fails += 1
            msg = str(exc).replace(url, url.split("?")[0])
            log.warning("feed dropped (%s); reconnecting in %.0fs", msg[:200], backoff)
            if fails >= 3 and len(urls) > 1:
                idx = (idx + 1) % len(urls)
                fails = 0
                since_fallback = time.time()
                log.warning("switching feed to %s", urls[idx].split("?")[0])
            await asyncio.sleep(backoff)
            backoff = min(backoff * 2, 30)


class Recorder:
    """Writes events for coins born during the session to gzip JSONL, for replay.

    Only coins whose create we saw are kept, and only for `window_s` after
    their launch, which keeps files to a manageable size. If `path` contains
    "{date}" (and "{hour}"), a new file is started each UTC day (or hour),
    e.g. data/rec-{date}_{hour}.jsonl.gz.
    """

    def __init__(self, path: str, window_s: float = 1800.0):
        self.template = path
        self.window_s = window_s
        self.born: dict[str, float] = {}
        self.count = 0
        self.path = ""
        self.fh = None
        self._last_prune = time.time()
        self._last_flush = time.time()
        self._open(time.time())

    def _open(self, t: float) -> None:
        d = datetime.fromtimestamp(t, timezone.utc)
        path = self.template.replace("{date}", d.strftime("%Y-%m-%d")).replace("{hour}", d.strftime("%H"))
        if path == self.path:
            return
        if self.fh:
            self.fh.close()
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        self.path = path
        self.fh = gzip.open(path, "at", encoding="utf-8")

    def write(self, e: Event) -> None:
        if isinstance(e, CreateEvent):
            self.born[e.mint] = e.t
        else:
            t0 = self.born.get(e.mint)
            if t0 is None or e.t - t0 > self.window_s:
                return
        self.fh.write(json.dumps(event_to_dict(e), separators=(",", ":")) + "\n")
        self.count += 1
        if e.t - self._last_prune > 60:
            self._last_prune = e.t
            self.born = {m: t for m, t in self.born.items() if e.t - t <= self.window_s}
            if "{" in self.template:
                self._open(e.t)
        if e.t - self._last_flush > 30:  # keep the file readable while it's being written
            self._last_flush = e.t
            self.fh.flush()
            self.fh.buffer.flush()

    def close(self) -> None:
        self.fh.close()


def replay_events(path: str) -> Iterator[Event]:
    opener = gzip.open if path.endswith(".gz") else open
    with opener(path, "rt", encoding="utf-8") as fh:
        while True:
            try:
                line = fh.readline()
            except (EOFError, gzip.BadGzipFile, OSError, zlib.error, UnicodeDecodeError):
                return  # file still being written, or cut off
            if not line:
                return
            line = line.strip()
            if line:
                try:
                    yield event_from_dict(json.loads(line))
                except (ValueError, TypeError, KeyError):
                    continue  # partial last line from an interrupted recording


__all__ = ["live_events", "Recorder", "replay_events", "TradeEvent"]
