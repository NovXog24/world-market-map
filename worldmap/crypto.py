# SPDX-FileCopyrightText: 2026 Novid Atkinson <https://github.com/NovXog24>
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The largest coins by market value, from CoinGecko's public API. No key, one fixed address, no redirects."""
from __future__ import annotations

import json
import math
import os
import ssl
import urllib.request

from . import USER_AGENT
from .catalog import STABLE

URL = ("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc"
       "&per_page=100&page=1&sparkline=false")
MAX_BYTES = 8 * 1024 * 1024


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def tls_context():
    """The system's certificates; certifi's list where Python has none of its own (python.org builds on macOS)."""
    if os.environ.get("SSL_CERT_FILE"):
        return ssl.create_default_context()
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def get_json(url, timeout=20, max_bytes=MAX_BYTES):
    opener = urllib.request.build_opener(_NoRedirect(), urllib.request.HTTPSHandler(context=tls_context()))
    request = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": USER_AGENT})
    with opener.open(request, timeout=timeout) as response:
        raw = response.read(max_bytes + 1)
    if len(raw) > max_bytes:
        raise ValueError("The answer was larger than expected")
    return json.loads(raw)


def _number(value):
    good = isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)
    return value if good else None


def top_coins(limit=60, get=get_json):
    """[{id, symbol, name, price, market_cap, change_24h}, ...] without stablecoins, largest first."""
    out = []
    for raw in get(URL):
        symbol = str(raw.get("symbol") or "").upper()[:20]
        cap, price = _number(raw.get("market_cap")), _number(raw.get("current_price"))
        if not symbol or symbol in STABLE or not cap or not price or cap <= 0 or price <= 0:
            continue
        out.append({"id": str(raw.get("id"))[:120], "symbol": symbol, "name": str(raw.get("name") or symbol)[:80],
                    "price": price, "market_cap": cap, "change_24h": _number(raw.get("price_change_percentage_24h"))})
    return out[:limit]
