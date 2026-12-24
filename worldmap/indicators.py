# SPDX-FileCopyrightText: 2026 Novid Atkinson <https://github.com/NovXog24>
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Reference technical indicators: SMA, EMA, Wilder RSI and Wilder ATR. Pure functions, list in -> list out.

Every function returns a list the same length as its input, with ``None`` where the indicator is not yet
defined (not enough history). Nothing here reads files, the network or a broker; it is arithmetic only.

Conventions (each is the one published by J. Welles Wilder, 1978, and used by StockCharts' worked examples):

* ``sma``  - plain mean of the last ``n`` values, computed from the window each time (no running-sum drift).
* ``ema``  - smoothing factor ``2/(n+1)``, seeded with the SMA of the first ``n`` values.
* ``rsi``  - Wilder's RSI: the first average gain/loss is the plain mean of the first ``n`` changes, then
  ``avg = (avg * (n-1) + x) / n``. With no losses it is 100; with no gains and no losses (a flat series) it is
  50, the neutral midpoint, because RS is undefined there.
* ``atr``  - Wilder's ATR: first ATR is the mean of the first ``n`` true ranges, then the same smoothing as RSI.
  By default the first true range is the first bar's high minus low (Wilder / StockCharts); pass
  ``include_first_range=False`` to start from the first bar that has a previous close.
"""
from __future__ import annotations

import math


def _period(n):
    n = int(n)
    if n < 1:
        raise ValueError("period must be at least 1")
    return n


def last(series):
    """The final value of an indicator series, or None for an empty one."""
    return series[-1] if series else None


def sma(values, n):
    n = _period(n)
    return [sum(values[i - n + 1:i + 1]) / n if i >= n - 1 else None for i in range(len(values))]


def ema(values, n):
    """EMA seeded with the SMA of the first ``n`` values. ``None`` inputs give ``None`` and keep the last value."""
    n = _period(n)
    out, k, prev = [], 2 / (n + 1), None
    for i, v in enumerate(values):
        if v is None:
            out.append(None)
            continue
        if prev is None:
            window = [x for x in values[max(0, i - n + 1): i + 1] if x is not None]
            prev = sum(window) / n if len(window) == n else None
            out.append(prev)
            continue
        prev = v * k + prev * (1 - k)
        out.append(prev)
    return out


def _rsi_value(avg_gain, avg_loss):
    if avg_loss == 0:
        return 100.0 if avg_gain > 0 else 50.0
    return 100.0 - 100.0 / (1.0 + avg_gain / avg_loss)


def rsi(closes, n=14):
    """Wilder RSI. The first value appears at index ``n`` (it needs ``n`` changes)."""
    n = _period(n)
    out = [None] * len(closes)
    if len(closes) <= n:
        return out
    gains = [max(0.0, closes[i] - closes[i - 1]) for i in range(1, len(closes))]
    losses = [max(0.0, closes[i - 1] - closes[i]) for i in range(1, len(closes))]
    ag, al = sum(gains[:n]) / n, sum(losses[:n]) / n
    out[n] = _rsi_value(ag, al)
    for i in range(n + 1, len(closes)):
        ag = (ag * (n - 1) + gains[i - 1]) / n
        al = (al * (n - 1) + losses[i - 1]) / n
        out[i] = _rsi_value(ag, al)
    return out


def true_ranges(highs, lows, closes, *, include_first_range=True):
    """True range per bar. The first bar has no previous close: its range is high - low, or None if excluded."""
    tr = [max(highs[i] - lows[i], abs(highs[i] - closes[i - 1]), abs(lows[i] - closes[i - 1]))
          for i in range(1, len(closes))]
    if not closes:
        return []
    return [highs[0] - lows[0] if include_first_range else None] + tr


def atr(highs, lows, closes, n=14, *, include_first_range=True):
    """Wilder ATR. With the default convention the first value appears at index ``n - 1``; otherwise at ``n``."""
    n = _period(n)
    if not len(highs) == len(lows) == len(closes):
        raise ValueError("highs, lows and closes must be the same length")
    tr = true_ranges(highs, lows, closes, include_first_range=include_first_range)
    out = [None] * len(tr)
    start = 0 if include_first_range else 1
    if len(tr) - start < n:
        return out
    prev = sum(tr[start:start + n]) / n
    out[start + n - 1] = prev
    for i in range(start + n, len(tr)):
        prev = (prev * (n - 1) + tr[i]) / n
        out[i] = prev
    return out


def macd(closes, fast=12, slow=26, signal_n=9):
    """MACD line, its signal line and the difference between them."""
    quick, slow_ = ema(closes, fast), ema(closes, slow)
    line = [a - b if a is not None and b is not None else None for a, b in zip(quick, slow_)]
    first = next((i for i, v in enumerate(line) if v is not None), len(line))
    signal = [None] * first + ema(line[first:], signal_n)
    hist = [a - b if a is not None and b is not None else None for a, b in zip(line, signal)]
    return line, signal, hist


def bollinger(closes, n=20, k=2.0):
    """Upper and lower band: ``k`` standard deviations around the ``n``-bar mean."""
    up, low = [], []
    for i, mid in enumerate(sma(closes, n)):
        if mid is None:
            up.append(None)
            low.append(None)
            continue
        window = closes[i - n + 1:i + 1]
        dev = math.sqrt(sum((x - mid) ** 2 for x in window) / n)
        up.append(mid + k * dev)
        low.append(mid - k * dev)
    return up, low
