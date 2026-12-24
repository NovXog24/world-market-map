# SPDX-FileCopyrightText: 2026 Novid Atkinson <https://github.com/NovXog24>
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Every country and territory (250, ISO 3166), built in layers so one failed source never empties the map.

  1. Base facts: mledoze/world-countries 5.1.0 (ODbL), shipped in data/world-countries.json. Works offline.
  2. Economy: World Bank Open Data. A snapshot (CC BY 4.0) ships in data/worldbank.json, so the map is full on the
     first start; the live API then refreshes it.
  3. Currencies: open.er-api.com daily rates per US dollar. A local daily history adds the 1D / 1M / 1Y moves.
  4. A short, hand-checked list of sanctions programs, countries without a stock exchange, and named estimates
     where the World Bank publishes nothing. Checked October 2026. Always check the official source yourself.
"""
from __future__ import annotations

import json
import os
import threading
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from . import CACHE_DIR, ROOT
from .crypto import get_json

VENDOR = ROOT / "data" / "world-countries.json"
SNAPSHOT = ROOT / "data" / "worldbank.json"
CACHE = CACHE_DIR / "countries.json"
FX_HISTORY = CACHE_DIR / "fx_history.json"
WB_URL = "https://api.worldbank.org/v2/country/all/indicator/{code}?format=json&mrnev=1&per_page=20000"
FX_URL = "https://open.er-api.com/v6/latest/USD"
WB_TTL = 24 * 3600
FX_TTL = 6 * 3600

# key, World Bank code, label, unit
INDICATORS = [
    ("gdp", "NY.GDP.MKTP.CD", "GDP", "usd"),
    ("gdp_pc", "NY.GDP.PCAP.CD", "GDP per person", "usd"),
    ("growth", "NY.GDP.MKTP.KD.ZG", "GDP growth", "pct"),
    ("inflation", "FP.CPI.TOTL.ZG", "Inflation", "pct"),
    ("unemployment", "SL.UEM.TOTL.ZS", "Unemployment", "pct"),
    ("population", "SP.POP.TOTL", "Population", "count"),
    ("current_account", "BN.CAB.XOKA.GD.ZS", "Current account (% of GDP)", "pct"),
    ("debt", "GC.DOD.TOTL.GD.ZS", "Central government debt (% of GDP)", "pct"),
    ("exports", "NE.EXP.GNFS.ZS", "Exports (% of GDP)", "pct"),
    ("fdi", "BX.KLT.DINV.WD.GD.ZS", "Foreign investment in (% of GDP)", "pct"),
    ("reserves", "FI.RES.TOTL.CD", "FX reserves incl. gold", "usd"),
    ("lending_rate", "FR.INR.LEND", "Bank lending rate", "pct"),
    ("mktcap", "CM.MKT.LCAP.GD.ZS", "Stock market value (% of GDP)", "pct"),
    ("listed", "CM.MKT.LDOM.NO", "Listed companies", "count"),
    ("life", "SP.DYN.LE00.IN", "Life expectancy", "years"),
]
WB_ALIAS = {"XKX": "UNK"}  # World Bank's Kosovo code → ISO user-assigned code used by the base dataset

# US Treasury (OFAC) country programs — checked Oct 2026. Lists people/companies worldwide too; this is country level only.
OFAC_URL = "https://ofac.treasury.gov/sanctions-programs-and-country-information"
US_SANCTIONS = {
    "comprehensive": {"CUB", "IRN", "PRK"},
    "regional": {"UKR"},                       # Crimea, so-called DNR and LNR regions: comprehensive embargo
    "broad": {"RUS", "BLR", "VEN"},
    "targeted": {"AFG", "MMR", "CAF", "COD", "ETH", "HKG", "IRQ", "LBN", "LBY", "MLI", "NIC", "SOM", "SSD", "SDN", "YEM", "SYR"},
}
UN_SANCTIONS = {"PRK", "IRN", "LBY", "SOM", "SSD", "SDN", "CAF", "COD", "YEM", "HTI", "IRQ"}
SANCTION_NOTES = {
    "UKR": "US comprehensive embargo covers the Crimea, Donetsk and Luhansk regions only (not Ukraine).",
    "SYR": "The US comprehensive embargo ended in 2025 (order of Jun 30, 2025; regulations removed Aug 2025). Targeted listings remain.",
    "IRN": "UN sanctions were reimposed in Sept 2025 (snapback).",
    "RUS": "Broad US restrictions (investment, tech, finance) — not a full embargo.",
}
NO_EXCHANGE = {
    "PRK": "No stock exchange. The won (KPW) isn't freely traded, so there is no market exchange rate.",
    "CUB": "No stock exchange. The peso's official and street rates are far apart.",
    "ERI": "No stock exchange.",
}
# Where the World Bank publishes nothing, a named official source fills in — always labeled.
CURATED = {
    "PRK": {
        "econ": {"growth": {"v": 3.5, "y": 2025, "src": "Bank of Korea estimate"},
                 "gdp": {"v": 33.79e9, "y": 2025, "src": "Bank of Korea estimate (nominal GNI ₩48.5T)"},
                 "gdp_pc": {"v": 1303.0, "y": 2025, "src": "Bank of Korea estimate (GNI per person ₩1.87M)"}},
        "notes": ["Closed, state-run economy. Growth topped 3% for a third straight year in 2025 (2023 +3.1%, 2024 +3.7%, 2025 +3.5%), "
                  "helped by trade with China and cooperation with Russia — Bank of Korea, Jul 31 2026.",
                  "Income per person is about 3.6% of South Korea's; the whole economy is about 1.8% of South Korea's.",
                  "World Bank and IMF publish no GDP for North Korea; Seoul's central bank estimate is the standard reference."],
        "sources": [{"name": "Bank of Korea via Korea Times (Yonhap), Jul 31 2026",
                     "url": "https://www.koreatimes.co.kr/foreignaffairs/northkorea/20260731/n-korean-economy-grows-over-3-for-3rd-consecutive-year-in-2025-bok"}],
    },
    "TWN": {"notes": ["The World Bank does not publish data for Taiwan. Official statistics: DGBAS (stat.gov.tw); central bank: cbc.gov.tw."],
            "sources": [{"name": "DGBAS national statistics", "url": "https://eng.stat.gov.tw"}]},
}
# Territories whose economy is counted inside another country's figures (or administered by it).
PARENT = {**{k: "FRA" for k in ("GLP", "MTQ", "GUF", "REU", "MYT", "BLM", "MAF", "SPM", "WLF", "PYF", "NCL", "ATF")},
          **{k: "GBR" for k in ("GGY", "JEY", "IMN", "AIA", "BMU", "VGB", "CYM", "FLK", "GIB", "MSR", "PCN", "SHN", "SGS", "TCA", "IOT")},
          **{k: "USA" for k in ("ASM", "GUM", "MNP", "PRI", "VIR", "UMI")},
          **{k: "NLD" for k in ("BES", "ABW", "CUW", "SXM")}, **{k: "DNK" for k in ("GRL", "FRO")},
          **{k: "AUS" for k in ("CXR", "CCK", "NFK", "HMD")}, **{k: "NZL" for k in ("COK", "NIU", "TKL")},
          **{k: "NOR" for k in ("SJM", "BVT")}, "ALA": "FIN", "HKG": "CHN", "MAC": "CHN"}
PLACE_NOTES = {
    "ATA": "Governed by the Antarctic Treaty — no country, no economy, research stations only.",
    "ESH": "Disputed territory: most is administered by Morocco; claimed by the Sahrawi Republic. No separate statistics.",
    "VAT": "City-state (Holy See). Publishes no national accounts; uses the euro.",
    "UNK": "Kosovo declared independence in 2008; recognized by about half of UN members. Uses the euro.",
}
SOURCES = [
    {"name": "World Countries dataset 5.1.0 (mledoze, ODbL)", "url": "https://github.com/mledoze/countries", "use": "names, capitals, borders, currencies, languages"},
    {"name": "Natural Earth via world-atlas 2.0.2", "url": "https://github.com/topojson/world-atlas", "use": "country shapes (public domain)"},
    {"name": "World Bank Open Data", "url": "https://data.worldbank.org", "use": "GDP, growth, inflation, jobs, debt, trade, markets"},
    {"name": "Rates by Exchange Rate API", "url": "https://www.exchangerate-api.com", "use": "currency per US dollar (daily)"},
    {"name": "US Treasury OFAC", "url": OFAC_URL, "use": "US sanctions programs (country level, checked Oct 2026)"},
    {"name": "Bank of Korea", "url": "https://www.bok.or.kr", "use": "North Korea estimates"},
]

_lock = threading.Lock()
_refreshing = threading.Event()


def _read(path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _write(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    os.replace(tmp, path)


# ---------------------------------------------------------------- layer 1: base (always available)
def base():
    rows = []
    for c in _read(VENDOR, []):
        cur = [{"code": k, "name": v.get("name"), "symbol": v.get("symbol")} for k, v in (c.get("currencies") or {}).items()]
        idd = c.get("idd") or {}
        rows.append({
            "iso3": c["cca3"], "iso2": c.get("cca2"), "ccn3": c.get("ccn3") or "", "name": c["name"]["common"],
            "official": c["name"].get("official"), "flag": c.get("flag", ""), "capital": (c.get("capital") or [None])[0],
            "region": c.get("region"), "subregion": c.get("subregion"), "lat": (c.get("latlng") or [None, None])[0],
            "lng": (c.get("latlng") or [None, None])[1], "area_km2": c.get("area"), "independent": c.get("independent"),
            "un_member": c.get("unMember"), "status": c.get("status"), "landlocked": c.get("landlocked"),
            "borders": c.get("borders") or [], "currencies": cur, "languages": list((c.get("languages") or {}).values()),
            "demonym": ((c.get("demonyms") or {}).get("eng") or {}).get("m"), "tld": (c.get("tld") or [None])[0],
            "calling": (idd.get("root") or "") + ((idd.get("suffixes") or [""])[0] if len(idd.get("suffixes") or []) == 1 else ""),
        })
    return sorted(rows, key=lambda r: r["name"])


# ---------------------------------------------------------------- layer 2: World Bank
def fetch_worldbank(get=get_json):
    """{iso3: {key: {"v", "y"}}} plus the list of indicators that failed (kept from cache upstream)."""
    out, failed = {}, []
    for key, code, _, _ in INDICATORS:
        try:
            payload = get(WB_URL.format(code=code))
            rows = payload[1] if isinstance(payload, list) and len(payload) > 1 and payload[1] else []
        except Exception:  # noqa: BLE001 — one indicator down never blocks the rest
            failed.append(key)
            continue
        for r in rows:
            iso = WB_ALIAS.get(r.get("countryiso3code"), r.get("countryiso3code"))
            if iso and r.get("value") is not None:
                out.setdefault(iso, {})[key] = {"v": r["value"], "y": int(r["date"]) if str(r.get("date", "")).isdigit() else r.get("date")}
    return out, failed


# ---------------------------------------------------------------- layer 3: currencies
def fetch_fx(get=get_json, today=None):
    d = get(FX_URL)
    if d.get("result") != "success" or not d.get("rates"):
        raise RuntimeError("fx feed returned no rates")
    hist = _read(FX_HISTORY, {})
    hist[(today or date.today()).isoformat()] = d["rates"]
    for k in sorted(hist)[:-400]:            # ~13 months of daily snapshots
        hist.pop(k, None)
    _write(FX_HISTORY, hist)
    return d["rates"], d.get("time_last_update_utc"), hist


def fx_moves(code, hist, today=None):
    """% change of the currency's value vs USD (positive = currency got stronger) over 1D / 1M / 1Y, from local history."""
    today = today or date.today()
    days = sorted(hist)
    if not days or code not in hist[days[-1]]:
        return {}
    now = hist[days[-1]][code]
    out = {}
    for label, back in (("1d", 1), ("1m", 30), ("1y", 365)):
        target = (today - timedelta(days=back)).isoformat()
        older = [d for d in days if d <= target and code in hist[d]]
        if older and now:
            out[label] = round((hist[older[-1]][code] / now - 1) * 100, 3)
    return out


# ---------------------------------------------------------------- merge
def _sanctions(iso3):
    us = next((lvl for lvl, s in US_SANCTIONS.items() if iso3 in s), None)
    un = iso3 in UN_SANCTIONS
    if not us and not un:
        return None
    return {"us": us, "un": un, "note": SANCTION_NOTES.get(iso3, ""), "source": OFAC_URL}


def merge(rows, wb, rates, rates_asof, hist):
    total = len(INDICATORS)
    for r in rows:
        iso = r["iso3"]
        econ = dict(wb.get(iso, {}))
        cur = CURATED.get(iso, {})
        for k, v in cur.get("econ", {}).items():
            econ.setdefault(k, v)           # official World Bank number wins whenever it exists
        r["econ"] = econ
        r["coverage"] = round(len([k for k in econ if k in {i[0] for i in INDICATORS}]) / total, 3)
        r["fx"] = [{"code": c["code"], "name": c["name"], "per_usd": rates.get(c["code"]), "as_of": rates_asof,
                    "moves": fx_moves(c["code"], hist) if c["code"] in rates else {}} for c in r["currencies"]]
        r["sanctions"] = _sanctions(iso)
        listed = econ.get("listed", {}).get("v")
        r["market"] = {"exchange": False if iso in NO_EXCHANGE else (True if listed else None),
                       "note": NO_EXCHANGE.get(iso, ""), "listed": listed}
        r["notes"] = list(cur.get("notes", [])) + ([PLACE_NOTES[iso]] if iso in PLACE_NOTES else [])
        r["sources"] = list(cur.get("sources", []))
        r["parent"] = PARENT.get(iso)
    names = {r["iso3"]: r["name"] for r in rows}
    for r in rows:
        if r["parent"] and not r["econ"].get("gdp"):
            r["notes"].append(f"Territory — its economy is counted in {names.get(r['parent'], r['parent'])}'s figures.")
    return rows


def build(get=get_json, previous=None):
    """Fetch every layer; anything that fails keeps the previous value. Returns the full payload."""
    prev = previous if previous is not None else _read(CACHE, {})
    prev_rows = {r["iso3"]: r for r in prev.get("countries", [])}
    if not prev_rows:
        prev_rows = {iso: {"econ": econ} for iso, econ in _read(SNAPSHOT, {}).get("econ", {}).items()}
    wb, failed = fetch_worldbank(get)
    for key in failed:                       # keep yesterday's numbers for any indicator that didn't load today
        for iso, r in prev_rows.items():
            if key in (r.get("econ") or {}) and "src" not in r["econ"][key]:
                wb.setdefault(iso, {})[key] = r["econ"][key]
    try:
        rates, asof, hist = fetch_fx(get)
        fx_ok = True
    except Exception:  # noqa: BLE001
        rates, asof, hist, fx_ok = prev.get("fx_rates", {}), prev.get("fx_asof"), _read(FX_HISTORY, {}), False
    rows = merge(base(), wb, rates, asof, hist)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    return {
        "generated_at": now, "count": len(rows), "countries": rows,
        "indicators": [{"key": k, "code": c, "label": l, "unit": u} for k, c, l, u in INDICATORS],
        "fx_rates": rates, "fx_asof": asof,
        "health": {"worldbank_failed": failed, "fx_ok": fx_ok,
                   "wb_at": now if len(failed) < len(INDICATORS) else prev.get("health", {}).get("wb_at"),
                   "fx_at": now if fx_ok else prev.get("health", {}).get("fx_at")},
        "sources": SOURCES,
    }


def refresh(get=get_json):
    if _refreshing.is_set():
        return False
    _refreshing.set()
    try:
        data = build(get)
        with _lock:
            _write(CACHE, data)
        return True
    finally:
        _refreshing.clear()


def _stale(data):
    h = data.get("health", {})

    def age(ts):
        try:
            return time.time() - datetime.fromisoformat(ts).timestamp()
        except (TypeError, ValueError):
            return 1e12
    return age(h.get("wb_at")) > WB_TTL or age(h.get("fx_at")) > FX_TTL


def payload(background=True):
    """Instant answer: the cached file if there is one, else the 250-country base. Refreshes in the background when stale."""
    data = _read(CACHE, None)
    if not data or not data.get("countries"):
        shipped = _read(SNAPSHOT, {})        # real World Bank figures that came with the program
        rows = merge(base(), shipped.get("econ", {}), {}, None, {})
        data = {"generated_at": None, "count": len(rows), "countries": rows, "pending": background, "sources": SOURCES,
                "indicators": [{"key": k, "code": c, "label": l, "unit": u} for k, c, l, u in INDICATORS],
                "health": {"wb_at": shipped.get("retrieved")}}
        stale = True
    else:
        stale = _stale(data)
    if stale and background and not _refreshing.is_set():
        threading.Thread(target=refresh, name="world-countries-refresh", daemon=True).start()
    data["refreshing"] = _refreshing.is_set()
    return data
