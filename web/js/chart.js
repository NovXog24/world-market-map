// World Market Map. Copyright (C) 2026 Novid Atkinson, https://github.com/NovXog24. SPDX-License-Identifier: AGPL-3.0-or-later
/* Shared helpers (tooltip, small line) and the chart window that opens when you click something.
   Drawn with TradingView Lightweight Charts. It shows what the price did. It gives no signals and no advice. */
(function () {
  "use strict";
  const LWC = window.LightweightCharts;
  const $ = (s, r = document) => r.querySelector(s);
  const num = (v) => typeof v === "number" && isFinite(v);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fixed = (v, d) => num(v) ? v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }) : "—";
  const decimals = (v) => { const a = Math.abs(v); return a >= 10 ? 2 : a >= 1 ? 3 : a >= 0.01 ? 4 : 7; };
  const price = (v) => num(v) ? fixed(v, decimals(v)) : "—";
  const pct = (v, d = 2) => { if (!num(v)) return "—"; const r = +v.toFixed(d) || 0; return (r > 0 ? "+" : "") + fixed(r, d) + "%"; };
  const big = (v) => !num(v) ? "—" : v >= 1e9 ? fixed(v / 1e9, 2) + "B" : v >= 1e6 ? fixed(v / 1e6, 2) + "M" : v >= 1e3 ? fixed(v / 1e3, 1) + "K" : fixed(v, 0);
  const tone = (v) => num(v) ? (v > 0 ? "up" : v < 0 ? "dn" : "") : "";
  const store = { get(k, d) { try { const v = localStorage.getItem("chart:" + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
                  set(k, v) { try { localStorage.setItem("chart:" + k, JSON.stringify(v)); } catch (_) {} } };

  // ---------------------------------------------------------------- tooltip and small line
  const tip = document.createElement("div"); tip.className = "smt-tip"; tip.setAttribute("aria-hidden", "true"); document.body.append(tip);
  function showTip(html, x, y) {
    tip.innerHTML = html; tip.dataset.on = "true"; const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(4, Math.min(innerWidth - w - 8, x + 14)) + "px"; tip.style.top = Math.max(4, y + h + 20 > innerHeight ? y - h - 12 : y + 16) + "px";
  }
  const hideTip = () => { tip.dataset.on = "false"; };
  function spark(values, w = 160, h = 40) {
    if (!values || values.length < 2) return "";
    const lo = Math.min(...values), hi = Math.max(...values), sx = w / (values.length - 1), sy = (hi - lo) || 1;
    const points = values.map((v, i) => (i * sx).toFixed(1) + "," + (h - 2 - (v - lo) / sy * (h - 4)).toFixed(1)).join(" ");
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline fill="none" stroke="${values[values.length - 1] >= values[0] ? "#35c27a" : "#f0525c"}" stroke-width="1.6" points="${points}"/></svg>`;
  }

  // ---------------------------------------------------------------- chart window
  const S = { symbol: null, tf: store.get("tf", "1y"), show: store.get("show", { sma20: true, sma50: true, sma200: true, bands: false, volume: true }), chart: null, data: null, turn: 0 };
  const TF = [["1h", "1 month"], ["6mo", "6 months"], ["1y", "1 year"], ["2y", "2 years"], ["5y", "5 years"]];
  const LINES = [["sma20", "20-day average", "#f2c94c"], ["sma50", "50-day average", "#5aa9ff"], ["sma200", "200-day average", "#d0218f"], ["bands", "Bands", "#7d8aa5"], ["volume", "Volume", "#56607a"]];
  const C = { up: "#35c27a", dn: "#f0525c", grid: "#1c2230", text: "#8a93a6" };
  const box = document.createElement("dialog"); box.className = "ch"; box.setAttribute("aria-label", "Chart");
  box.innerHTML = `<div class="ch-head"><div><h2><span id="ch-symbol"></span><small id="ch-name"></small></h2><div class="mut" id="ch-where"></div></div>
      <div style="display:flex;gap:10px;align-items:flex-start"><div class="ch-px"><strong id="ch-last"></strong><div id="ch-change"></div></div><button type="button" class="ch-x" aria-label="Close the chart">×</button></div></div>
    <div class="ch-tools"><div class="ch-seg" id="ch-tf" role="group" aria-label="Time range">${TF.map(([k, l]) => `<button type="button" data-tf="${k}">${l}</button>`).join("")}</div>
      <div class="ch-seg" id="ch-lines" role="group" aria-label="Lines">${LINES.map(([k, l, c]) => `<button type="button" data-k="${k}"><i style="background:${c}"></i>${l}</button>`).join("")}</div></div>
    <div class="ch-wrap"><div class="ch-legend" id="ch-legend"></div><div class="ch-canvas" id="ch-canvas"></div><div class="ch-note" id="ch-note" role="status"></div></div>
    <dl class="ch-facts" id="ch-facts"></dl><div class="ch-foot" id="ch-foot"></div>`;
  document.body.append(box);
  const line = (key, times) => { const v = S.data.series[key]; return times.map((t, i) => num(v[i]) ? { time: t, value: v[i] } : { time: t }); };
  const clearChart = () => { if (S.chart) { S.chart.remove(); S.chart = null; } };

  function draw() {
    clearChart();
    const d = S.data, times = d.bars.map((b) => b.time), last = d.facts.last, intraday = typeof times[0] === "number";
    const chart = S.chart = LWC.createChart($("#ch-canvas"), { autoSize: true, layout: { background: { type: "solid", color: "#11151d" }, textColor: C.text, fontSize: 11,
        attributionLogo: true, panes: { separatorColor: "#283044", separatorHoverColor: "#3b4864", enableResize: true } },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } }, crosshair: { mode: LWC.CrosshairMode.Normal },
      rightPriceScale: { borderColor: "#283044" }, timeScale: { borderColor: "#283044", timeVisible: intraday, secondsVisible: false, rightOffset: 4 } });
    const add = (type, options, pane) => chart.addSeries(type, { priceLineVisible: false, lastValueVisible: false, ...options }, pane);
    const candles = add(LWC.CandlestickSeries, { upColor: C.up, downColor: C.dn, wickUpColor: C.up, wickDownColor: C.dn, borderVisible: false, lastValueVisible: true,
      priceFormat: { type: "price", precision: decimals(last), minMove: 10 ** -decimals(last) } }, 0);
    candles.setData(d.bars.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })));
    if (S.show.volume && d.bars.some((b) => b.volume > 0)) {
      const volume = add(LWC.HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "vol" }, 0);
      volume.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
      volume.setData(d.bars.map((b) => ({ time: b.time, value: b.volume || 0, color: b.close >= b.open ? "#35c27a55" : "#f0525c55" })));
    }
    const over = (key, color, lineWidth = 1.4) => add(LWC.LineSeries, { color, lineWidth, crosshairMarkerVisible: false }, 0).setData(line(key, times));
    LINES.slice(0, 3).forEach(([key, , color]) => { if (S.show[key]) over(key, color, key === "sma200" ? 1.8 : 1.4); });
    if (S.show.bands) { over("bb_up", "#7d8aa5", 1); over("bb_lo", "#7d8aa5", 1); }
    const rsi = add(LWC.LineSeries, { color: "#b58cff", lineWidth: 1.4, lastValueVisible: true }, 1); rsi.setData(line("rsi", times));
    [70, 30].forEach((p) => rsi.createPriceLine({ price: p, color: "#8a93a677", lineWidth: 1, lineStyle: LWC.LineStyle.Dashed, axisLabelVisible: true, title: "" }));
    add(LWC.HistogramSeries, {}, 2).setData(times.map((t, i) => { const v = d.series.macd_hist[i]; return num(v) ? { time: t, value: v, color: v >= 0 ? "#35c27a99" : "#f0525c99" } : { time: t }; }));
    add(LWC.LineSeries, { color: "#5aa9ff", lineWidth: 1.2 }, 2).setData(line("macd", times));
    add(LWC.LineSeries, { color: "#f2994a", lineWidth: 1.2 }, 2).setData(line("macd_signal", times));
    try { const p = chart.panes(), h = $("#ch-canvas").clientHeight; p[0].setHeight(h * 0.66); p[1].setHeight(h * 0.15); p[2].setHeight(h * 0.15); } catch (_) {}
    const at = new Map(times.map((t, i) => [String(t), i]));
    const legend = (i) => { const b = d.bars[i]; if (!b) return; const before = d.bars[i - 1]?.close, change = before ? (b.close / before - 1) * 100 : null;
      $("#ch-legend").innerHTML = `<span>${esc(intraday ? new Date(b.time * 1000).toLocaleString() : b.time)}</span>` + [["O", b.open], ["H", b.high], ["L", b.low], ["C", b.close]].map(([k, v]) => `<span><em>${k}</em> ${price(v)}</span>`).join("") +
        `<span class="${tone(change)}">${pct(change)}</span>` + (b.volume ? `<span><em>Volume</em> ${big(b.volume)}</span>` : "") + (num(d.series.rsi[i]) ? `<span><em>RSI</em> ${fixed(d.series.rsi[i], 1)}</span>` : ""); };
    legend(d.bars.length - 1);
    chart.subscribeCrosshairMove((p) => { if (!p || p.time == null) return legend(d.bars.length - 1); const t = typeof p.time === "object" ? `${p.time.year}-${String(p.time.month).padStart(2, "0")}-${String(p.time.day).padStart(2, "0")}` : p.time;
      const i = at.get(String(t)); if (i != null) legend(i); });
    chart.timeScale().fitContent();
  }
  function facts() {
    const f = S.data.facts, row = (k, v, c = "") => `<div><dt>${k}</dt><dd class="${c}">${v}</dd></div>`, move = (k, l) => row(l, pct(f.chg[k]), tone(f.chg[k]));
    $("#ch-facts").innerHTML = move("1w", "1 week") + move("1m", "1 month") + move("3m", "3 months") + move("ytd", "This year") + move("1y", "1 year") +
      row("52-week high", price(f.high_52w)) + row("Below the high", pct(f.from_high_pct), tone(f.from_high_pct)) + row("52-week low", price(f.low_52w)) + row("Above the low", pct(f.from_low_pct), tone(f.from_low_pct)) +
      row("vs 20-day average", pct(f.sma20_pct), tone(f.sma20_pct)) + row("vs 50-day average", pct(f.sma50_pct), tone(f.sma50_pct)) + row("vs 200-day average", pct(f.sma200_pct), tone(f.sma200_pct)) +
      row("RSI (14)", fixed(f.rsi14, 1)) + row("Typical daily move", price(f.atr14)) + row("Volatility, month", num(f.vol_month) ? fixed(f.vol_month, 2) + "%" : "—") + (f.volume ? row("Volume", big(f.volume)) + row("vs 50-day volume", num(f.rel_volume) ? fixed(f.rel_volume, 2) + "×" : "—") : "");
  }
  function press() {
    box.querySelectorAll("#ch-tf button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tf === S.tf)));
    box.querySelectorAll("#ch-lines button").forEach((b) => b.setAttribute("aria-pressed", String(!!S.show[b.dataset.k])));
  }
  async function load(symbol) {
    const turn = ++S.turn; hideTip(); S.symbol = symbol; press();
    if (!box.open) { ["#ch-name", "#ch-where", "#ch-last", "#ch-change", "#ch-legend", "#ch-facts", "#ch-foot"].forEach((s) => $(s).textContent = ""); clearChart(); box.showModal(); }
    $("#ch-symbol").textContent = symbol; $("#ch-note").textContent = "Loading the chart…";
    try {
      const r = await fetch(`/api/chart?symbol=${encodeURIComponent(symbol)}&tf=${encodeURIComponent(S.tf)}`), d = await r.json();
      if (turn !== S.turn) return; if (!r.ok) throw new Error(d.detail || r.status);
      S.data = d; $("#ch-note").textContent = "";
      $("#ch-name").textContent = d.name || ""; $("#ch-where").textContent = [d.kind, d.country, d.currency].filter(Boolean).join(" · ");
      $("#ch-last").textContent = price(d.facts.last); $("#ch-change").innerHTML = `<span class="${tone(d.facts.chg["1d"])}">${pct(d.facts.chg["1d"])}</span> <span class="mut">last close ${esc(d.facts.as_of)}</span>`;
      facts(); draw(); $("#ch-foot").textContent = `Source: ${String(d.source).replace(/\.$/, "")}. Charts drawn with TradingView Lightweight Charts. This shows what the price did. It is not advice.`;
    } catch (e) { if (turn === S.turn) { clearChart(); $("#ch-note").textContent = "No chart: " + e.message; } }
  }
  box.addEventListener("click", (e) => {
    if (e.target === box || e.target.closest(".ch-x")) return box.close();
    const tf = e.target.closest("[data-tf]"), key = e.target.closest("[data-k]");
    if (tf) { S.tf = tf.dataset.tf; store.set("tf", S.tf); load(S.symbol); }
    else if (key) { S.show[key.dataset.k] = !S.show[key.dataset.k]; store.set("show", S.show); press(); if (S.data) draw(); }
  });
  box.addEventListener("close", () => { S.turn++; clearChart(); });
  // Enter or Space on a tile or a table row does what a click does.
  document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches?.(".gm-tile,.gm-mtile,tr[tabindex]")) { e.preventDefault(); e.target.click(); } });
  document.addEventListener("scroll", hideTip, { passive: true, capture: true });
  fetch("/api/about").then((r) => r.json()).then((a) => { document.body.dataset.demo = String(!!a.demo); }).catch(() => {});
  window.WorldMap = { load, showTip, hideTip, spark };
})();
