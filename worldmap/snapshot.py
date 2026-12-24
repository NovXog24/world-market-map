# SPDX-FileCopyrightText: 2026 Novid Atkinson <https://github.com/NovXog24>
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Builds the one picture every view shares: stocks sized by value, crypto, commodities, indices, currencies, rates.

Market value = shares x price x exchange rate to US dollars (London pence and similar quotes are divided by 100).
Commodities, indices and currencies have no market value, so they are never given a made-up size.
The last good picture is kept on disk and shown at once on the next start, then refreshed in the background.
"""
from __future__ import annotations

import json
import math
import threading
import time
from datetime import datetime, timezone

from . import CACHE_DIR, SOURCE, crypto, prices
from .catalog import CURRENCIES, INDICES, MACRO, RATES, REGION, STOCKS

FILE = CACHE_DIR / "map.json"
TTL = 3600                                               # refresh the whole map once an hour
MINOR = {"GBp": ("GBP", 0.01), "ZAc": ("ZAR", 0.01), "ILA": ("ILS", 0.01)}
_lock = threading.Lock()
_building = threading.Event()
_state: dict = {"at": 0.0, "map": None, "message": "", "retry_at": 0.0}


def clean(x):
    """Round floats and turn NaN or infinity into null, so the browser always gets valid JSON."""
    if isinstance(x, float):
        return round(x, 6) if math.isfinite(x) else None
    if isinstance(x, dict):
        return {k: clean(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [clean(v) for v in x]
    return x


def _say(text):
    _state["message"] = text


def needed_symbols(shares, coins):
    currencies = {row.get("currency") for row in shares.values() if row.get("currency")}
    fx = ({MINOR.get(c, (c, 1))[0] for c in currencies} | {c[0] for c in CURRENCIES}) - {"USD", None}
    order = ([s[0] for s in STOCKS] + [m[0] for m in MACRO] + [i[0] for i in INDICES] + [r[0] for r in RATES]
             + [f"{c}USD=X" for c in sorted(fx)] + [f"{c['symbol']}-USD" for c in coins])
    return list(dict.fromkeys(order))


def assemble(series, shares, coins, sources=None):
    """Pure function: price histories, share counts and coins in; the complete map out."""
    perf, spark = prices.performance, prices.spark

    def row(symbol):
        ser = series.get(symbol) or []
        if len(ser) < 2:                                    # one lonely price says nothing: report it as unavailable
            return ser, None
        return ser, {"s": symbol, "last": ser[-1][1], "asof": ser[-1][0], "chg": perf(ser), "spark": spark(ser)}

    fx = {"USD": 1.0}
    for symbol, ser in series.items():
        if ser and symbol.endswith("USD=X") and len(symbol) == 8:
            fx[symbol[:3]] = ser[-1][1]
    stocks, missing = [], []
    for symbol, name, country, sector in STOCKS:
        _, base = row(symbol)
        info = shares.get(symbol, {})
        currency = info.get("currency") or "USD"
        major, scale = MINOR.get(currency, (currency, 1.0))
        if not base or not info.get("shares") or not fx.get(major):
            missing.append(symbol)
            continue
        stocks.append({**base, "name": name, "country": country, "region": REGION.get(country, "Other"), "sector": sector,
                       "currency": currency, "cap": info["shares"] * base["last"] * scale * fx[major]})
    coin_rows = []
    for coin in coins:
        symbol = f"{coin['symbol']}-USD"
        ser, base = row(symbol)
        same = bool(base) and abs(base["last"] / coin["price"] - 1) < 0.1     # the ticker must really be this coin
        change = dict(base["chg"]) if same else {}
        change["1d"] = coin.get("change_24h")
        coin_rows.append({"s": symbol if same else None, "id": coin["id"], "name": coin["name"], "sym": coin["symbol"],
                          "sector": "Crypto", "region": "Crypto (global)", "country": "Global", "currency": "USD",
                          "cap": coin["market_cap"], "last": coin["price"], "chg": change, "history_verified": same,
                          "spark": base["spark"] if same else []})
    macro, world, unavailable = [], [], []
    for symbol, name, group in MACRO:
        _, base = row(symbol)
        if base and group not in ("World Indices", "Currencies", "Rates & Vol"):      # those live on the world board
            macro.append({**base, "name": name, "group": group})
    for kind, rows in (("Stock market", INDICES), ("Rates & volatility", RATES)):
        for symbol, name, country, region, flag in rows:
            _, base = row(symbol)
            if not base:
                unavailable.append(f"{name} ({country})")
                continue
            world.append({**base, "name": name, "country": country, "region": region, "flag": flag, "kind": kind})
    for code, name, country, region, flag in CURRENCIES:
        _, base = row(f"{code}USD=X")
        if not base:
            unavailable.append(f"{name} ({code})")
            continue
        world.append({**base, "name": f"{name} ({code})", "country": country, "region": region, "flag": flag,
                      "kind": "Currency vs USD", "per_usd": 1 / base["last"] if base["last"] else None})
    world += [{**m, "country": "Global", "region": "Global", "flag": "\U0001F310", "kind": "Commodity"} for m in macro]
    world += [{**c, "region": "Global", "flag": "\U0001FA99", "kind": "Crypto"} for c in coin_rows if c["history_verified"]]
    world += [{**s, "flag": "", "kind": "Stock"} for s in stocks]
    return clean({
        "stocks": stocks, "crypto": coin_rows, "macro": macro, "world": world, "unavailable": unavailable, "fx_to_usd": fx,
        "coverage": {"stocks": len(stocks), "stocks_listed": len(STOCKS), "missing": missing, "crypto": len(coin_rows),
                     "macro": len(macro), "world": len(world),
                     "markets": sum(1 for w in world if w["kind"] == "Stock market"),
                     "currencies": sum(1 for w in world if w["kind"] == "Currency vs USD")},
        "sources": sources or (f"Prices and share counts: {SOURCE}. Crypto values and 24-hour change: CoinGecko. "
                               "Values are converted to US dollars. Commodity tiles are equal in size, because futures have no market value."),
        "built_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    })


def build():
    _say("Asking CoinGecko for the largest coins…")
    try:
        coins = crypto.top_coins()
    except Exception:  # noqa: BLE001 - the map still works without crypto
        coins = []
    _say("Looking up share counts. This happens once a day.")
    shares = prices.share_counts(lambda done, total: _say(f"Looking up share counts: {done} of {total}. This happens once a day."))
    symbols = needed_symbols(shares, coins)
    _say(f"Loading two years of prices: 0 of {len(symbols)}")
    series = prices.daily_closes(symbols, lambda done, total: _say(f"Loading two years of prices: {done} of {total}"))
    return assemble(series, shares, coins)


def _load_saved():
    if _state["map"] is None and FILE.exists():
        try:
            _state["map"], _state["at"] = json.loads(FILE.read_text(encoding="utf-8")), FILE.stat().st_mtime
        except (OSError, ValueError):
            pass


def _refresh(builder):
    try:
        fresh = builder()
        old, good = _state["map"], fresh["coverage"]["stocks"]
        with _lock:
            if old and good < 0.8 * old["coverage"]["stocks"]:
                _state["retry_at"] = time.time() + 120          # never replace a good map with a thin one
            elif good:
                _state.update(map=fresh, at=time.time(), retry_at=0.0)
                FILE.parent.mkdir(parents=True, exist_ok=True)
                tmp = FILE.with_suffix(".tmp")
                tmp.write_text(json.dumps(fresh), encoding="utf-8")
                tmp.replace(FILE)                               # atomic swap: a crash cannot leave half a file
            else:
                _state["retry_at"] = time.time() + 60
                _say("The price source did not answer. Trying again in a minute.")
    except Exception as error:  # noqa: BLE001
        _state["retry_at"] = time.time() + 60
        _say(f"The price source did not answer ({type(error).__name__}). Trying again in a minute.")
    finally:
        _building.clear()


def get(builder=build):
    """The newest map at once; a refresh runs in the background when it is more than an hour old."""
    with _lock:
        _load_saved()
        due = time.time() - _state["at"] > TTL and time.time() >= _state["retry_at"]
        if due and not _building.is_set():
            _building.set()
            threading.Thread(target=_refresh, args=(builder,), name="map-build", daemon=True).start()
        current, at = _state["map"], _state["at"]
    if current is None:
        return {"building": _building.is_set(), "message": _state["message"] or "Building the map. The first start takes about a minute."}
    return {**current, "building": _building.is_set(), "age_seconds": round(max(0.0, time.time() - at))}


def saved():
    """The current map without starting a refresh. Charts are served only for tickers that are on it."""
    with _lock:
        _load_saved()
        return _state["map"] or {"world": []}
