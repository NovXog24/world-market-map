# SPDX-FileCopyrightText: 2026 Novid Atkinson <https://github.com/NovXog24>
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Made-up prices, so the whole program runs with no internet and nothing installed. The page says DEMO the whole time.

The numbers come from a fixed random seed. They are not real, not old real data, and not a forecast.
"""
from __future__ import annotations

import math
import random
from datetime import date, datetime, timedelta, timezone

from . import charts, snapshot
from .catalog import CURRENCIES, INDICES, MACRO, RATES, STOCKS

LABEL = "DEMO: these prices are made up. Start without --demo for real, delayed market data."
COINS = [("BTC", "Bitcoin"), ("ETH", "Ethereum"), ("BNB", "BNB"), ("SOL", "Solana"), ("XRP", "XRP"), ("DOGE", "Dogecoin"),
         ("ADA", "Cardano"), ("TRX", "TRON"), ("LINK", "Chainlink"), ("AVAX", "Avalanche"), ("XLM", "Stellar"), ("DOT", "Polkadot"),
         ("LTC", "Litecoin"), ("BCH", "Bitcoin Cash"), ("UNI", "Uniswap"), ("NEAR", "NEAR"), ("ATOM", "Cosmos"), ("FIL", "Filecoin")]
MONEY = {"United States": "USD", "Canada": "CAD", "United Kingdom": "GBP", "Switzerland": "CHF", "Denmark": "DKK", "Sweden": "SEK",
         "Japan": "JPY", "China": "CNY", "Hong Kong": "HKD", "Taiwan": "TWD", "South Korea": "KRW", "India": "INR", "Australia": "AUD",
         "Brazil": "BRL", "Mexico": "MXN", "Saudi Arabia": "SAR", "South Africa": "ZAR", "Singapore": "SGD"}


# Rough sizes only, so one US dollar does not look like one yen. Not real rates.
ROUGH = {"JPY": 0.007, "KRW": 0.0007, "INR": 0.012, "IDR": 0.00006, "VND": 0.00004, "CLP": 0.001, "COP": 0.00025, "HUF": 0.003,
         "PKR": 0.0036, "NGN": 0.0007, "ARS": 0.0008, "KES": 0.008, "BDT": 0.008, "PHP": 0.017, "THB": 0.03, "TWD": 0.03, "RUB": 0.012,
         "TRY": 0.024, "EGP": 0.02, "CZK": 0.045, "SEK": 0.1, "NOK": 0.1, "DKK": 0.15, "ZAR": 0.055, "MXN": 0.055, "HKD": 0.13, "CNY": 0.14}


def _days(n, today=None):
    day, out = today or date.today(), []
    while len(out) < n:
        if day.weekday() < 5:
            out.append(day.isoformat())
        day -= timedelta(days=1)
    return out[::-1]


def walk(symbol, start, n=540, drift=0.0004, swing=0.016):
    rng, price, out = random.Random("world-market-map:" + symbol), start, []
    tilt = rng.uniform(-0.0009, 0.0013)
    for day in _days(n):
        price *= math.exp(drift + tilt + rng.gauss(0, swing))
        out.append((day, price))
    return out


def build():
    series, shares = {}, {}
    seen: dict = {}
    for symbol, _, country, sector in STOCKS:
        rng = random.Random("size:" + symbol)
        rank = seen[(country, sector)] = seen.get((country, sector), 0) + 1
        base = 1.6e12 if country == "United States" else 2.6e11
        currency = MONEY.get(country, "EUR")
        price = rng.uniform(20, 400)
        series[symbol] = walk(symbol, price)
        shares[symbol] = {"currency": currency, "shares": base / rank ** 0.85 * rng.uniform(0.35, 1.3) / series[symbol][-1][1]}
    for code, *_ in CURRENCIES:
        series[f"{code}USD=X"] = walk(code, ROUGH.get(code, 0.8), swing=0.004, drift=0)
    for symbol, *_ in INDICES + RATES:
        series[symbol] = walk(symbol, random.Random(symbol).uniform(900, 24000) if symbol not in {r[0] for r in RATES} else 4.2, swing=0.009)
    for symbol, *_ in MACRO:
        series.setdefault(symbol, walk(symbol, random.Random(symbol).uniform(3, 900), swing=0.014))
    coins = []
    for i, (symbol, name) in enumerate(COINS, 1):
        series[f"{symbol}-USD"] = ser = walk(symbol, 40000 / i ** 2.1, swing=0.03)
        coins.append({"id": name.lower(), "symbol": symbol, "name": name, "price": ser[-1][1], "market_cap": 9e11 / i ** 1.4,
                      "change_24h": (ser[-1][1] / ser[-2][1] - 1) * 100})
    return {**snapshot.assemble(series, shares, coins, sources=LABEL), "demo": True}


def bars(symbol, period, interval):
    n = {"60m": 160, "1d": 1260, "1wk": 260}[interval]
    ser = walk(symbol + interval, random.Random(symbol).uniform(20, 400), n=n, swing=0.004 if interval == "60m" else 0.015)
    rng, out, previous = random.Random(symbol + "bars"), [], ser[0][1]
    start = int(datetime.now(timezone.utc).timestamp()) // 3600 * 3600 - n * 3600
    for i, (day, close) in enumerate(ser):
        wick = close * 0.007
        out.append({"time": start + i * 3600 if interval == "60m" else day, "open": previous, "close": close,
                    "high": max(previous, close) + rng.random() * wick, "low": min(previous, close) - rng.random() * wick,
                    "volume": rng.uniform(1e6, 9e6)})
        previous = close
    if interval == "1wk":
        first = date.today() - timedelta(weeks=n)
        for i, bar in enumerate(out):
            bar["time"] = (first + timedelta(weeks=i)).isoformat()
    return out


def view(symbol, tf="1y"):
    return {**charts.view(symbol, tf, get_bars=bars, source=LABEL), "demo": True}
