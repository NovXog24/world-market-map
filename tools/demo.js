// World Market Map. Copyright (C) 2026 Novid Atkinson, https://github.com/NovXog24. SPDX-License-Identifier: AGPL-3.0-or-later
/* Only in the demo that runs without the program: answers the page's questions from files that tools/make_demo.py wrote.
   Charts are a few made-up shapes, computed by the real Python code and scaled to the price on the tile. */
(function () {
  "use strict";
  const here = new URL(".", document.baseURI), real = window.fetch && window.fetch.bind(window), kept = {};
  const read = (name) => kept[name] ??= (async () => {
    const inside = document.getElementById("data-" + name);          // the one-file demo carries its data inside
    return inside ? JSON.parse(inside.textContent) : (await real(new URL(`data/${name}.json`, here))).json();
  })();
  const say = (body, status = 200) => ({ ok: status === 200, status, json: async () => body });
  const PRICES = ["open", "high", "low", "close"], LINES = ["sma20", "sma50", "sma200", "macd", "macd_signal", "macd_hist", "atr", "bb_up", "bb_lo"], FACTS = ["last", "high_52w", "low_52w", "atr14"];
  async function chart(symbol, tf) {
    const row = (await read("map")).world.find((r) => r.s === symbol);
    if (!row) return say({ detail: "That name is not on this map" }, 404);
    const shape = [...symbol].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 9973, 7) % SHAPES, d = structuredClone(await read(`chart-${shape}-${tf}`)), k = row.last;
    d.bars.forEach((b) => PRICES.forEach((p) => { b[p] *= k; }));
    LINES.forEach((l) => { d.series[l] = d.series[l].map((v) => v == null ? v : v * k); });
    FACTS.forEach((f) => { if (d.facts[f] != null) d.facts[f] *= k; });
    return say({ ...d, symbol, name: row.name, kind: row.kind, country: row.country, currency: row.currency });
  }
  window.fetch = async function (address) {
    const url = new URL(address, "http://demo.invalid"), q = url.searchParams;
    if (url.pathname === "/api/about") return say({ demo: true });
    if (url.pathname === "/api/map") return say(await read("map"));
    if (url.pathname === "/api/countries") return say(await read("countries"));
    if (url.pathname === "/api/chart") return chart(q.get("symbol"), q.get("tf"));
    if (url.pathname.endsWith("/countries-50m.json")) return say(await read("shapes"));
    return say({ detail: "Not part of the demo" }, 404);
  };
})();
