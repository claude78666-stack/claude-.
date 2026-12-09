"""Event sources: the live Solana RPC log stream, and recorded files for replay."""

from __future__ import annotations

import asyncio
import gzip
import json
import logging
import time
from typing import AsyncIterator, Iterator

import websockets

from .events import (PUMP_PROGRAM, CreateEvent, Event, TradeEvent, decode_logs_notification,
                     event_from_dict, event_to_dict)

log = logging.getLogger("pumpbot.feed")


async def live_events(rpc_ws_url: str, commitment: str = "confirmed") -> AsyncIterator[Event]:
    """Yield pump.fun events forever, reconnecting with backoff when the socket drops."""
    backoff = 1.0
    sub = {"jsonrpc": "2.0", "id": 1, "method": "logsSubscribe",
           "params": [{"mentions": [PUMP_PROGRAM]}, {"commitment": commitment}]}
    while True:
        try:
            async with websockets.connect(rpc_ws_url, open_timeout=20, ping_interval=20,
                                          max_size=2**24) as ws:
                await ws.send(json.dumps(sub))
                ack = json.loads(await asyncio.wait_for(ws.recv(), 20))
                if "error" in ack:
                    raise RuntimeError(f"subscribe failed: {ack['error']}")
                log.info("connected to %s", rpc_ws_url.split("?")[0])
                backoff = 1.0
                async for raw in ws:
                    now = time.time()
                    for ev in decode_logs_notification(json.loads(raw), now):
                        yield ev
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # network errors, server disconnects
            log.warning("feed dropped (%s); reconnecting in %.0fs", exc, backoff)
            await asyncio.sleep(backoff)
            backoff = min(backoff * 2, 30)


class Recorder:
    """Writes events for coins born during the session to gzip JSONL, for replay.

    Only coins whose create we saw are kept, and only for `window_s` after
    their launch, which keeps files to a manageable size.
    """

    def __init__(self, path: str, window_s: float = 1800.0):
        self.fh = gzip.open(path, "at", encoding="utf-8")
        self.window_s = window_s
        self.born: dict[str, float] = {}
        self.count = 0
        self._last_prune = time.time()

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

    def close(self) -> None:
        self.fh.close()


def replay_events(path: str) -> Iterator[Event]:
    opener = gzip.open if path.endswith(".gz") else open
    with opener(path, "rt", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if line:
                try:
                    yield event_from_dict(json.loads(line))
                except (ValueError, TypeError, KeyError):
                    continue  # partial last line from an interrupted recording


__all__ = ["live_events", "Recorder", "replay_events", "TradeEvent"]
