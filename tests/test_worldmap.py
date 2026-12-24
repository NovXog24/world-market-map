# SPDX-FileCopyrightText: 2026 Novid Atkinson <https://github.com/NovXog24>
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Run with:  python -m unittest -v     No internet and no extra packages are needed."""
import http.client
import json
import re
import socket
import sys
import tempfile
import threading
import unittest
from datetime import date
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from worldmap import ROOT, catalog, charts, countries, crypto, demo, indicators, prices, server, snapshot  # noqa: E402


class Numbers(unittest.TestCase):
    def test_wilder_rsi_and_atr(self):
        self.assertEqual(indicators.rsi([5.0] * 20)[-1], 50.0)                    # flat: neutral, not 100
        self.assertEqual(indicators.rsi([float(i) for i in range(1, 30)])[-1], 100.0)
        self.assertEqual(indicators.atr([2.0] * 20, [1.0] * 20, [1.5] * 20)[-1], 1.0)

    def test_periods_without_history_stay_empty(self):
        moves = prices.performance([("2026-01-02", 100.0), ("2026-01-05", 110.0)])
        self.assertAlmostEqual(moves["1d"], 10.0)
        self.assertIsNone(moves["1y"])

    def test_year_to_date_starts_from_last_years_close(self):
        self.assertAlmostEqual(prices.performance([("2025-12-31", 50.0), ("2026-01-02", 60.0)])["ytd"], 20.0)

    def test_pence_are_turned_into_dollars(self):
        symbol = "AZN.L"
        series = {symbol: [("2026-01-01", 10000.0), ("2026-01-02", 10000.0)], "GBPUSD=X": [("2026-01-01", 1.25), ("2026-01-02", 1.25)]}
        built = snapshot.assemble(series, {symbol: {"shares": 1e9, "currency": "GBp"}}, [])
        self.assertAlmostEqual(built["stocks"][0]["cap"], 1e9 * 100 * 1.25)
        self.assertEqual(len(built["coverage"]["missing"]), len(catalog.STOCKS) - 1)    # the rest is reported, not guessed

    def test_a_ticker_for_another_coin_is_not_used(self):
        coin = {"id": "x", "symbol": "XYZ", "name": "Xyz", "price": 1.0, "market_cap": 5.0, "change_24h": 1.0}
        built = snapshot.assemble({"XYZ-USD": [("2026-01-01", 9.0), ("2026-01-02", 9.0)]}, {}, [coin])
        self.assertFalse(built["crypto"][0]["history_verified"])
        self.assertIsNone(built["crypto"][0]["s"])

    def test_not_a_number_never_reaches_the_page(self):
        self.assertEqual(snapshot.clean({"a": float("nan"), "b": [float("inf"), 1.0]}), {"a": None, "b": [None, 1.0]})

    def test_lists_are_consistent(self):
        symbols = [s[0] for s in catalog.STOCKS]
        self.assertEqual(len(symbols), len(set(symbols)))
        self.assertEqual({s[2] for s in catalog.STOCKS} - set(catalog.REGION), set())
        for symbol in symbols + [m[0] for m in catalog.MACRO] + [i[0] for i in catalog.INDICES]:
            self.assertEqual(prices.normalize(symbol), symbol)

    def test_stablecoins_are_left_out(self):
        rows = [{"id": n, "symbol": n, "name": n, "current_price": 1, "market_cap": 9} for n in ("usdt", "btc")]
        self.assertEqual([c["symbol"] for c in crypto.top_coins(get=lambda url: rows)], ["BTC"])


class Countries(unittest.TestCase):
    def test_every_country_offline(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(countries, "CACHE", Path(folder) / "c.json"):
            data = countries.payload(background=False)
        self.assertEqual(data["count"], 250)
        self.assertGreater(sum(1 for c in data["countries"] if c["econ"].get("gdp")), 200)

    def test_one_failed_source_keeps_the_old_values(self):
        def broken(url, **_):
            raise OSError("offline")
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(countries, "CACHE", Path(folder) / "c.json"), \
                mock.patch.object(countries, "FX_HISTORY", Path(folder) / "fx.json"):
            data = countries.build(broken)
        germany = next(c for c in data["countries"] if c["iso3"] == "DEU")
        self.assertIn("gdp", germany["econ"])
        self.assertFalse(data["health"]["fx_ok"])

    def test_currency_moves(self):
        history = {"2026-01-01": {"EUR": 1.0}, "2026-01-31": {"EUR": 0.8}}
        self.assertAlmostEqual(countries.fx_moves("EUR", history, date(2026, 1, 31))["1m"], 25.0)


class LocalOnly(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        ready = threading.Event()
        cls.url = None

        def started(url):
            cls.url = url
            ready.set()
        threading.Thread(target=server.serve, args=(0, True, started), daemon=True).start()
        ready.wait(20)
        cls.port = int(re.search(r":(\d+)/", cls.url).group(1))

    def ask(self, path="/", method="GET", **headers):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        connection.putrequest(method, path, skip_host=True, skip_accept_encoding=True)
        connection.putheader("Host", headers.pop("Host", f"127.0.0.1:{self.port}"))
        for key, value in headers.items():
            connection.putheader(key.replace("_", "-"), value)
        connection.endheaders()
        answer = connection.getresponse()
        body = answer.read()
        connection.close()
        return answer, body

    def test_only_this_computer_can_reach_it(self):
        self.assertEqual(server.HOST, "127.0.0.1")
        try:
            address = socket.gethostbyname(socket.gethostname())
        except OSError:
            self.skipTest("this computer has no other address")
        if address.startswith("127."):
            self.skipTest("this computer has no other address")
        with self.assertRaises(OSError):
            socket.create_connection((address, self.port), timeout=2)

    def test_other_names_and_other_websites_are_refused(self):
        self.assertEqual(self.ask(Host="evil.example")[0].status, 403)                       # DNS rebinding
        self.assertEqual(self.ask("/api/map", Sec_Fetch_Site="cross-site")[0].status, 403)
        self.assertEqual(self.ask("/js/chart.js", Sec_Fetch_Site="same-site")[0].status, 403)
        link = {"Sec_Fetch_Site": "cross-site", "Sec_Fetch_Mode": "navigate", "Sec_Fetch_Dest": "document"}
        self.assertEqual(self.ask("/", **link)[0].status, 200)                               # a plain link may open the page
        self.assertEqual(self.ask("/", **{**link, "Sec_Fetch_Dest": "iframe"})[0].status, 403)

    def test_nothing_can_be_written(self):
        for method in ("POST", "PUT", "DELETE", "PATCH", "OPTIONS"):
            self.assertEqual(self.ask("/api/map", method)[0].status, 501, method)

    def test_files_outside_the_page_folder_do_not_exist(self):
        for path in ("/../README.md", "/%2e%2e/README.md", "/css/../../worldmap/server.py", "//etc/passwd", "/.cache/map.json", "/js/"):
            self.assertEqual(self.ask(path)[0].status, 404, path)

    def test_headers(self):
        answer, _ = self.ask()
        policy = answer.getheader("Content-Security-Policy")
        self.assertIn("default-src 'none'", policy)
        self.assertNotIn("unsafe-eval", policy)
        self.assertNotIn("script-src 'self' 'unsafe-inline'", policy)
        self.assertEqual(answer.getheader("X-Content-Type-Options"), "nosniff")
        self.assertIsNone(answer.getheader("Access-Control-Allow-Origin"))
        self.assertNotIn("Python", answer.getheader("Server"))

    def test_charts_exist_only_for_the_map(self):
        self.assertEqual(self.ask("/api/chart?symbol=NVDA")[0].status, 200)
        self.assertEqual(self.ask("/api/chart?symbol=NOTHERE")[0].status, 404)
        self.assertEqual(self.ask("/api/chart?symbol=%3Cscript%3E")[0].status, 422)
        self.assertEqual(self.ask("/api/chart?symbol=NVDA&tf=99y")[0].status, 422)

    def test_demo_says_so(self):
        body = json.loads(self.ask("/api/map")[1])
        self.assertTrue(body["demo"])
        self.assertIn("made up", body["sources"])
        self.assertEqual(body["coverage"]["stocks"], len(catalog.STOCKS))

    def test_demo_charts_in_every_range(self):
        for tf in charts.TIMEFRAMES:
            self.assertGreater(len(demo.view("NVDA", tf)["bars"]), 100, tf)


class Page(unittest.TestCase):
    def test_the_page_loads_nothing_from_elsewhere(self):
        html = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
        for address in re.findall(r'(?:src|href)="([^"]+)"', re.sub(r"<a [^>]*>", "", html)):
            self.assertTrue(address.startswith("/") and not address.startswith("//"), address)
        for script in (ROOT / "web" / "js").glob("*.js"):
            for address in re.findall(r'fetch\(\s*[`"]([^`"]+)', script.read_text(encoding="utf-8")):
                self.assertTrue(address.startswith(("/api/", "/vendor/")), address)

    def test_no_advice(self):
        text = " ".join(p.read_text(encoding="utf-8") for p in (ROOT / "web" / "js").glob("*.js"))
        self.assertIsNone(re.search(r"STRONG BUY|\bverdict\b|BUY line", text))


if __name__ == "__main__":
    unittest.main()
