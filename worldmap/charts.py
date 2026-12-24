# SPDX-FileCopyrightText: 2026 Novid Atkinson <https://github.com/NovXog24>
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The chart that opens when you click something: bars, averages, RSI, MACD, and plain facts about the price.

It describes what happened. It gives no buy or sell signals and no forecasts.
"""
from __future__ import annotations

import math
from datetime import datetime, timezone

from . import SOURCE, prices
from .indicators import atr, bollinger, macd, rsi, sma
from .snapshot import clean

TIMEFRAMES = {"1h": ("1mo", "60m", None), "6mo": ("5y", "1d", 126), "1y": ("5y", "1d", 252),
              "2y": ("5y", "1d", 504), "5y": ("5y", "1wk", None)}


def study(bars):
    close = [b["close"] for b in bars]
    high, low = [b["high"] for b in bars], [b["low"] for b in bars]
    line, signal, hist = macd(close)
    up, lo = bollinger(close)
    return {"sma20": sma(close, 20), "sma50": sma(close, 50), "sma200": sma(close, 200), "rsi": rsi(close),
            "macd": line, "macd_signal": signal, "macd_hist": hist, "atr": atr(high, low, close), "bb_up": up, "bb_lo": lo}


def _volatility(bars, n):
    if len(bars) <= n:
        return None
    moves = [bars[i]["close"] / bars[i - 1]["close"] - 1 for i in range(len(bars) - n, len(bars))]
    mean = sum(moves) / n
    return math.sqrt(sum((m - mean) ** 2 for m in moves) / n) * 100


def facts(daily, ind):
    last, year = daily[-1]["close"], daily[-252:]
    high, low = max(b["high"] for b in year), min(b["low"] for b in year)
    away = lambda key: (last / ind[key][-1] - 1) * 100 if ind[key][-1] else None  # noqa: E731
    volumes = [b["volume"] for b in daily[-50:]]
    average = sum(volumes) / len(volumes)
    return {"last": last, "as_of": str(daily[-1]["time"]), "chg": prices.performance([(str(b["time"]), b["close"]) for b in daily]),
            "high_52w": high, "low_52w": low, "from_high_pct": (last / high - 1) * 100, "from_low_pct": (last / low - 1) * 100,
            "sma20_pct": away("sma20"), "sma50_pct": away("sma50"), "sma200_pct": away("sma200"),
            "rsi14": ind["rsi"][-1], "atr14": ind["atr"][-1], "vol_week": _volatility(daily, 5), "vol_month": _volatility(daily, 21),
            "volume": daily[-1]["volume"], "avg_volume_50": average, "rel_volume": daily[-1]["volume"] / average if average else None}


def view(symbol, tf="1y", get_bars=prices.bars, source=SOURCE):
    symbol = prices.normalize(symbol)
    if tf not in TIMEFRAMES:
        raise ValueError("Unknown time range")
    daily = get_bars(symbol, "5y", "1d")
    if len(daily) < 30:
        raise LookupError(f"No usable price history for {symbol}")
    period, interval, keep = TIMEFRAMES[tf]
    bars = daily if interval == "1d" else get_bars(symbol, period, interval)
    daily_study = study(daily)
    ind = daily_study if bars is daily else study(bars)
    cut = max(0, len(bars) - keep) if keep else 0
    return clean({"symbol": symbol, "tf": tf, "bars": bars[cut:], "series": {k: v[cut:] for k, v in ind.items()},
                  "facts": facts(daily, daily_study), "source": source,
                  "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds")})
