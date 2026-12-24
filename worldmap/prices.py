# SPDX-FileCopyrightText: 2026 Novid Atkinson <https://github.com/NovXog24>
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Prices and share counts from Yahoo Finance, through the open-source yfinance library. Unofficial and delayed."""
from __future__ import annotations

import json
import math
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from . import CACHE_DIR
from .catalog import PERIODS, STOCKS

SYMBOL = re.compile(r"^[A-Z0-9^][A-Z0-9.\-=^]{0,19}$")
SHARES_FILE = CACHE_DIR / "shares.json"
SHARES_TTL = 24 * 3600
BARS_TTL = 300
_download_lock = threading.Lock()    # yfinance.download keeps results in a module-wide dict, so one download at a time
_cache: dict = {}
_cache_lock = threading.Lock()


def _yf():
    from .yf_safe import install
    install()
    import warnings
    warnings.filterwarnings("ignore", category=DeprecationWarning, module=r"yfinance(\..*)?")   # the version is pinned
    import yfinance
    return yfinance


def normalize(symbol: str) -> str:
    s = (symbol or "").strip().upper()
    if not SYMBOL.fullmatch(s):
        raise ValueError("That is not a ticker this program understands")
    return s


def performance(series):
    """{period: % change} from [(date, close), ...]. A period without enough history is None, never a guess."""
    out = {}
    if len(series) < 2:
        return out
    last = series[-1][1]
    for key, n in PERIODS.items():
        if n is None:                                   # year to date: against the last close of the previous year
            year = series[-1][0][:4]
            before = [c for d, c in series if d[:4] < year]
            base = before[-1] if before else next((c for d, c in series if d[:4] == year), None)
        else:
            base = series[-1 - n][1] if len(series) > n else None
        out[key] = (last / base - 1) * 100 if base else None
    return out


def spark(series, n=40):
    tail = [c for _, c in series[-126:]]
    step = max(1, len(tail) // n)
    return [round(c, 6) for c in tail[::step]][-n:]


def _closes(frame, symbol, many):
    try:
        column = (frame[symbol]["Close"] if many else frame["Close"]).dropna()
        return [(i.strftime("%Y-%m-%d"), float(v)) for i, v in column.items() if math.isfinite(float(v)) and float(v) > 0]
    except Exception:  # noqa: BLE001 - a missing symbol is reported as missing, never filled in
        return []


def daily_closes(symbols, progress=lambda done, total: None, chunk=60, period="2y"):
    """{symbol: [(date, close), ...]} in batches, with one retry per batch."""
    yf, series = _yf(), {}
    for i in range(0, len(symbols), chunk):
        part = symbols[i:i + chunk]
        for attempt in range(2):
            want = [s for s in part if not series.get(s)]
            if not want:
                break
            try:
                with _download_lock:
                    frame = yf.download(want, period=period, interval="1d", auto_adjust=False, progress=False,
                                        group_by="ticker", threads=True, timeout=20)
                for s in want:
                    series[s] = _closes(frame, s, True) or (_closes(frame, s, False) if len(want) == 1 else [])
            except Exception:  # noqa: BLE001
                pass
            if attempt == 0 and any(not series.get(s) for s in part):
                time.sleep(2)
        progress(min(i + chunk, len(symbols)), len(symbols))
    return series


def _one_share_count(symbol):
    yf = _yf()
    try:
        fast = yf.Ticker(symbol).fast_info
        shares, currency = fast.get("shares"), fast.get("currency")
        if not shares:
            shares = (yf.Ticker(symbol).info or {}).get("sharesOutstanding")
        return symbol, {"shares": float(shares) if shares else None, "currency": currency}
    except Exception:  # noqa: BLE001
        return symbol, {"shares": None, "currency": None}


def share_counts(progress=lambda done, total: None):
    """Shares outstanding and trading currency per stock. Looked up once a day; a failed lookup keeps the old value."""
    symbols = [s[0] for s in STOCKS]
    try:
        saved = json.loads(SHARES_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        saved = {"ts": 0, "data": {}}
    old = saved.get("data", {})
    fresh = time.time() - saved.get("ts", 0) < SHARES_TTL
    want = [s for s in symbols if not (fresh and old.get(s, {}).get("shares"))]
    if not want:
        return old
    data, done = dict(old), 0
    with ThreadPoolExecutor(max_workers=8) as pool:
        for symbol, row in pool.map(_one_share_count, want):
            if row["shares"] or symbol not in data:
                data[symbol] = row
            done += 1
            if done % 20 == 0 or done == len(want):
                progress(done, len(want))
    SHARES_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = SHARES_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps({"ts": time.time(), "data": data}), encoding="utf-8")
    tmp.replace(SHARES_FILE)
    return data


def bars(symbol, period, interval):
    """Open/high/low/close/volume bars for one instrument. Only finished intraday bars are kept."""
    key = (symbol, period, interval)
    with _cache_lock:
        hit = _cache.get(key)
        if hit and time.monotonic() - hit[0] < BARS_TTL:
            return hit[1]
    yf, intraday = _yf(), interval.endswith("m")
    out = {}
    frame = yf.Ticker(symbol).history(period=period, interval=interval, auto_adjust=False, timeout=12)
    for index, row in frame.iterrows():
        o, h, l, c = (float(row[k]) for k in ("Open", "High", "Low", "Close"))
        if not all(math.isfinite(x) and x > 0 for x in (o, h, l, c)):
            continue
        stamp = int(index.timestamp()) if intraday else index.strftime("%Y-%m-%d")
        if intraday and stamp + int(interval[:-1]) * 60 > time.time():
            continue
        volume = float(row.get("Volume", 0) or 0)
        out[stamp] = {"time": stamp, "open": o, "high": max(h, o, c), "low": min(l, o, c), "close": c,
                      "volume": volume if math.isfinite(volume) and volume >= 0 else 0.0}
    rows = [out[k] for k in sorted(out)]
    if rows:                                            # an empty answer is a provider hiccup: never keep it
        with _cache_lock:
            if len(_cache) > 128:
                _cache.pop(min(_cache, key=lambda k: _cache[k][0]))
            _cache[key] = (time.monotonic(), rows)
    return rows
