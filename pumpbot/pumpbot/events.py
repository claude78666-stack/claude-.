"""Pump.fun on-chain events and a decoder for the program's log output.

The pump.fun program (6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P) emits Anchor
events as base64 "Program data:" log lines. We read them through a plain
Solana RPC `logsSubscribe`, which works on the free public endpoint.
"""

from __future__ import annotations

import base64
import binascii
import struct
from dataclasses import asdict, dataclass

PUMP_PROGRAM = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P"

# sha256("event:<Name>")[:8]
TRADE_DISC = bytes.fromhex("bddb7fd34ee661ee")
CREATE_DISC = bytes.fromhex("1b72a94ddeeb6376")
COMPLETE_DISC = bytes.fromhex("5f72619cd42e9808")

LAMPORTS = 1e9
TOKEN_UNITS = 1e6  # pump.fun tokens have 6 decimals

_B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def b58encode(raw: bytes) -> str:
    n = int.from_bytes(raw, "big")
    out = []
    while n:
        n, r = divmod(n, 58)
        out.append(_B58[r])
    pad = len(raw) - len(raw.lstrip(b"\0"))
    return "1" * pad + "".join(reversed(out))


@dataclass(slots=True)
class CreateEvent:
    t: float  # local receive time (unix seconds)
    slot: int
    sig: str
    mint: str
    name: str
    symbol: str
    uri: str
    creator: str
    user: str
    v_sol: float
    v_tok: float
    type: str = "create"


@dataclass(slots=True)
class TradeEvent:
    t: float
    slot: int
    sig: str
    mint: str
    is_buy: bool
    user: str
    sol: float
    tokens: float
    v_sol: float  # virtual reserves AFTER this trade
    v_tok: float
    creator: str
    type: str = "trade"


@dataclass(slots=True)
class CompleteEvent:
    t: float
    slot: int
    sig: str
    mint: str
    type: str = "complete"


Event = CreateEvent | TradeEvent | CompleteEvent

_TYPES = {"create": CreateEvent, "trade": TradeEvent, "complete": CompleteEvent}


def event_to_dict(e: Event) -> dict:
    return asdict(e)


def event_from_dict(d: dict) -> Event:
    return _TYPES[d["type"]](**d)


def _read_str(d: bytes, o: int) -> tuple[str, int]:
    (n,) = struct.unpack_from("<I", d, o)
    o += 4
    return d[o : o + n].decode("utf-8", errors="replace"), o + n


def decode_event(data: bytes, t: float, slot: int, sig: str) -> Event | None:
    """Decode one Anchor event payload. Returns None for events we don't use."""
    disc = data[:8]
    try:
        if disc == TRADE_DISC:
            mint = b58encode(data[8:40])
            sol, tok = struct.unpack_from("<QQ", data, 40)
            is_buy = data[56] == 1
            user = b58encode(data[57:89])
            _ts, v_sol, v_tok = struct.unpack_from("<qQQ", data, 89)
            creator = b58encode(data[177:209]) if len(data) >= 209 else ""
            return TradeEvent(
                t=t, slot=slot, sig=sig, mint=mint, is_buy=is_buy, user=user,
                sol=sol / LAMPORTS, tokens=tok / TOKEN_UNITS,
                v_sol=v_sol / LAMPORTS, v_tok=v_tok / TOKEN_UNITS, creator=creator,
            )
        if disc == CREATE_DISC:
            o = 8
            name, o = _read_str(data, o)
            symbol, o = _read_str(data, o)
            uri, o = _read_str(data, o)
            mint = b58encode(data[o : o + 32])
            user = b58encode(data[o + 64 : o + 96])
            creator = b58encode(data[o + 96 : o + 128])
            _ts, v_tok, v_sol = struct.unpack_from("<qQQ", data, o + 128)
            return CreateEvent(
                t=t, slot=slot, sig=sig, mint=mint, name=name, symbol=symbol, uri=uri,
                creator=creator, user=user, v_sol=v_sol / LAMPORTS, v_tok=v_tok / TOKEN_UNITS,
            )
        if disc == COMPLETE_DISC:
            return CompleteEvent(t=t, slot=slot, sig=sig, mint=b58encode(data[40:72]))
    except (struct.error, IndexError):
        return None
    return None


def decode_logs_notification(msg: dict, t: float) -> list[Event]:
    """Turn one `logsNotification` websocket message into events."""
    try:
        result = msg["params"]["result"]
        value = result["value"]
    except (KeyError, TypeError):
        return []
    if value.get("err") is not None:
        return []  # failed transaction: nothing happened on-chain
    slot = result.get("context", {}).get("slot", 0)
    sig = value.get("signature", "")
    out: list[Event] = []
    for line in value.get("logs") or ():
        if not line.startswith("Program data: "):
            continue
        try:
            raw = base64.b64decode(line[14:], validate=True)
        except (binascii.Error, ValueError):
            continue  # truncated log line
        ev = decode_event(raw, t, slot, sig)
        if ev is not None:
            out.append(ev)
    return out
