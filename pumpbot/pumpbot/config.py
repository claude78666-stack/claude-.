"""Settings. Every value can be overridden from a TOML file (see config.example.toml)."""

from __future__ import annotations

import tomllib
from dataclasses import dataclass, field, fields, is_dataclass
from pathlib import Path


@dataclass
class FeedConfig:
    # Free public endpoint works but drops connections under load; a paid RPC
    # (Helius, Triton, QuickNode...) is more reliable. Never put keys in git.
    rpc_ws_url: str = "wss://api.mainnet-beta.solana.com"
    commitment: str = "confirmed"
    # Used when rpc_ws_url keeps failing (e.g. a free plan out of credits). The main URL
    # is tried again every fallback_retry_s.
    fallback_ws_urls: list = field(default_factory=lambda: ["wss://api.mainnet-beta.solana.com"])
    fallback_retry_s: float = 1800.0


def redact(url: str) -> str:
    """URL without its query string, so API keys never reach logs or the database."""
    return url.split("?")[0]


def public_dict(cfg) -> dict:
    """asdict(cfg) with feed URLs redacted, safe to store."""
    from dataclasses import asdict
    d = asdict(cfg)
    f = d.get("feed", {})
    f["rpc_ws_url"] = redact(f.get("rpc_ws_url", ""))
    f["fallback_ws_urls"] = [redact(u) for u in f.get("fallback_ws_urls", [])]
    return d


@dataclass
class PaperConfig:
    starting_balance_sol: float = 1.0
    fee_bps: float = 125.0          # pump.fun protocol 0.95% + creator 0.30%
    priority_fee_sol: float = 0.0005  # priority fee + tip per transaction
    base_fee_sol: float = 0.000005
    latency_ms: float = 1500.0      # decision -> transaction lands
    extra_slippage_bps: float = 100.0  # pessimism on top of curve math


@dataclass
class RiskConfig:
    position_size_sol: float = 0.05
    max_open_positions: int = 3
    daily_loss_limit_sol: float = 0.25   # realized loss per UTC day that stops new entries
    min_balance_sol: float = 0.1
    trading_enabled: bool = True         # false = keep watching and recording, open no new trades
    min_market_volume_sol: float = 0.0   # skip new buys while all of pump.fun traded less than this in the last hour (0 = off)


@dataclass
class EntryConfig:
    min_age_s: float = 20.0      # watch a coin at least this long before buying
    max_age_s: float = 300.0     # stop considering it after this
    # 1. rug / dev checks
    max_dev_hold_pct: float = 10.0
    max_creator_launches: int = 2      # serial launchers in this session are skipped
    min_mcap_sol: float = 32.0
    max_mcap_sol: float = 150.0
    max_progress: float = 0.70
    # 2. bundle / sniper check
    bundle_slots: int = 1              # buys this many slots after create count as bundled
    max_bundle_pct: float = 20.0
    # 3. holder concentration ("whales")
    max_top10_pct: float = 35.0        # excluding the dev
    max_single_holder_pct: float = 8.0
    min_unique_buyers: int = 15
    min_smart_wallets: int = 0         # needs a smart_wallets.txt list to be useful
    # 4. momentum ("heat")
    window_s: float = 30.0
    min_volume_growth: float = 2.0     # SOL volume, last window vs the window before
    min_window_volume_sol: float = 3.0
    min_buy_sell_ratio: float = 1.5    # buy SOL / sell SOL in the last window
    max_window_volume_sol: float = 0.0   # skip coins hotter than this in the window (0 = off)
    max_single_buy_sol: float = 0.0      # skip coins where any one buy was bigger (0 = off)


@dataclass
class ExitConfig:
    stop_loss_pct: float = 20.0
    # take-profit ladder: [gain %, fraction of the ORIGINAL position to sell]
    take_profit: list = field(default_factory=lambda: [[30.0, 0.25], [100.0, 0.25], [250.0, 0.25]])
    trail_activate_pct: float = 30.0
    trail_pct: float = 25.0           # exit all if price falls this far from its peak
    max_hold_s: float = 1200.0
    stale_s: float = 120.0            # no trades for this long -> exit
    exit_on_dev_sell: bool = True
    moon_bag_pct: float = 0.0         # % of the original tokens kept forever once a take profit filled


@dataclass
class Config:
    feed: FeedConfig = field(default_factory=FeedConfig)
    paper: PaperConfig = field(default_factory=PaperConfig)
    risk: RiskConfig = field(default_factory=RiskConfig)
    entry: EntryConfig = field(default_factory=EntryConfig)
    exit: ExitConfig = field(default_factory=ExitConfig)
    smart_wallets_file: str = ""
    db_path: str = "data/paper.db"


def _apply(obj, data: dict, path: str = "") -> None:
    known = {f.name: f for f in fields(obj)}
    for key, val in data.items():
        if key not in known:
            raise ValueError(f"unknown setting: {path}{key}")
        cur = getattr(obj, key)
        if is_dataclass(cur):
            if not isinstance(val, dict):
                raise ValueError(f"{path}{key} must be a table")
            _apply(cur, val, f"{path}{key}.")
        else:
            if isinstance(cur, float) and isinstance(val, int):
                val = float(val)
            setattr(obj, key, val)


def load_config(path: str | None) -> Config:
    cfg = Config()
    if path:
        with open(path, "rb") as fh:
            _apply(cfg, tomllib.load(fh))
    return cfg


def load_smart_wallets(path: str) -> set[str]:
    if not path:
        return set()
    p = Path(path)
    if not p.exists():
        return set()
    return {ln.split("#")[0].strip() for ln in p.read_text().splitlines() if ln.split("#")[0].strip()}
