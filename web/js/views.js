// World Market Map. Copyright (C) 2026 Novid Atkinson, https://github.com/NovXog24. SPDX-License-Identifier: AGPL-3.0-or-later
/* The other views: a sortable world board, a bubble chart (one year against a shorter period) and a color matrix.
   They share one snapshot with the treemap. Hover for the numbers, click for the chart. */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const num = (v) => typeof v === "number" && isFinite(v);
  const pct = (v, d = 1) => { if (!num(v)) return "—"; const r = +v.toFixed(d) || 0; return (r > 0 ? "+" : "") + r.toFixed(d) + "%"; };
  const store = { get(k, d) { try { const v = localStorage.getItem("gview:" + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
                  set(k, v) { try { localStorage.setItem("gview:" + k, JSON.stringify(v)); } catch (_) {} } };
  if (!store.get("countries_intro", false)) { store.set("view", "countries"); store.set("countries_intro", true); }  // the first visit starts with the globe
  const V = { view: store.get("view", "map"), kind: store.get("kind", "Stock market"), region: store.get("region", "All"), sort: store.get("sort", ["chg.1d", -1]),
              period: store.get("period", "1m"), data: null };
  const KINDS = [["Stock market", "Stock markets"], ["Currency vs USD", "Currencies"], ["Commodity", "Commodities"], ["Crypto", "Crypto"], ["Rates & volatility", "Rates & vol"], ["Stock", "Top stocks"], ["All", "Everything"]];
  const PER = [["1d", "1D"], ["1w", "1W"], ["1m", "1M"], ["3m", "3M"], ["ytd", "YTD"], ["1y", "1Y"]];
  const heat = (v, scale) => { if (!num(v)) return "#262b36"; const x = Math.max(-1, Math.min(1, v / scale)); const a = x >= 0 ? [48, 204, 90] : [246, 53, 56], m = [65, 69, 84], t = Math.abs(x);
    return `rgb(${m.map((c, i) => Math.round(c + (a[i] - c) * t)).join(",")})`; };
  const SC = { "1d": 3, "1w": 6, "1m": 10, "3m": 15, ytd: 30, "1y": 40 };
  // black or white, whichever reads better on a heat or label color (same rule as in world-countries.js)
  const inkOn = (c) => { const p = c[0] === "#" ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : c.match(/\d+/g).slice(0, 3).map(Number);
    const l = p.map((x) => (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2] > 0.179 ? "#000000" : "#ffffff"; };
  const fill = (c) => `background:${c};color:${inkOn(c)}`;
  function tip(r) {
    return `${esc(r.flag || "")} <b>${esc(r.name)}</b> <span class="mut">${esc(r.s || "")} · ${esc(r.kind || r.sector || "")}</span>` +
      `<br>${PER.map(([k, l]) => `${l} <b style="color:${num(r.chg?.[k]) ? (r.chg[k] >= 0 ? "#35c27a" : "#f0525c") : "#8a93a6"}">${pct(r.chg?.[k])}</b>`).join(" · ")}` +
      (r.per_usd ? `<br>${r.per_usd.toPrecision(6)} per US dollar` : "") + (window.WorldMap ? window.WorldMap.spark(r.spark, 200, 40) : "") + '<div class="mut">Click for the chart</div>';
  }
  const rows = () => { const w = V.data?.world || []; return w.filter((r) => (V.kind === "All" || r.kind === V.kind || (V.kind === "Commodity" && String(r.kind).startsWith("Commodity"))) && (V.region === "All" || r.region === V.region)); };
  const get = (r, path) => path.split(".").reduce((o, k) => o?.[k], r);
  const seg = (id, cur, opts) => `<div class="gm-seg" id="${id}">${opts.map(([v, l]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${cur === v}">${l}</button>`).join("")}</div>`;
  // ---------------------------------------------------------------- renderers
  function board(host) {
    const list = rows().slice().sort((a, b) => { const [k, dir] = V.sort; const x = get(a, k), y = get(b, k);
      return ((typeof x === "string" ? x.localeCompare(y) : (x ?? -1e9) - (y ?? -1e9))) * dir; });
    const th = (k, l) => `<th data-sort="${k}" class="${V.sort[0] === k ? "on" : ""}">${l}${V.sort[0] === k ? (V.sort[1] > 0 ? " ▲" : " ▼") : ""}</th>`;
    host.innerHTML = `<table class="gv-table"><thead><tr>${th("name", "Market")}${th("region", "Region")}${th("last", "Last")}${PER.map(([k, l]) => th("chg." + k, l)).join("")}<th>6 months</th></tr></thead><tbody>
      ${list.map((r, i) => `<tr data-i="${i}" tabindex="0"><td><span class="gv-flag">${esc(r.flag || "")}</span><b>${esc(r.name)}</b><div class="mut">${esc(r.country || "")}${r.kind === "Stock" ? " · " + esc(r.sector) : ""}</div></td><td class="mut">${esc(r.region)}</td>
        <td>${num(r.last) ? r.last.toLocaleString(undefined, { maximumFractionDigits: r.last < 10 ? 4 : 2 }) : "—"}</td>
        ${PER.map(([k]) => `<td style="${fill(heat(r.chg?.[k], SC[k]))}">${pct(r.chg?.[k])}</td>`).join("")}
        <td>${window.WorldMap ? window.WorldMap.spark(r.spark, 90, 24) : ""}</td></tr>`).join("")}</tbody></table>
      ${V.data.unavailable?.length ? `<div class="gm-src">Unavailable from public feeds today: ${esc(V.data.unavailable.join(", "))}.</div>` : ""}`;
    host.querySelectorAll("th[data-sort]").forEach((h) => h.onclick = () => { const k = h.dataset.sort; V.sort = [k, V.sort[0] === k ? -V.sort[1] : -1]; store.set("sort", V.sort); board(host); });
    host._list = list;
  }
  function bubble(host) {
    const list = rows().filter((r) => num(r.chg?.["1y"]) && num(r.chg?.[V.period])), W = host.clientWidth || 1000, H = Math.max(460, Math.round(W * 0.48)), P = 46;
    if (!list.length) { host.innerHTML = '<div class="mut" style="padding:30px">No data for this filter.</div>'; return; }
    const xs = list.map((r) => r.chg["1y"]), ys = list.map((r) => r.chg[V.period]);
    const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
    const x0 = Math.min(0, q(xs, 0.03)), x1 = Math.max(0, q(xs, 0.97)), y0 = Math.min(0, q(ys, 0.03)), y1 = Math.max(0, q(ys, 0.97));
    const X = (v) => P + (Math.max(x0, Math.min(x1, v)) - x0) / ((x1 - x0) || 1) * (W - 2 * P), Y = (v) => H - P - (Math.max(y0, Math.min(y1, v)) - y0) / ((y1 - y0) || 1) * (H - 2 * P);
    const caps = list.map((r) => r.cap || 0), maxCap = Math.max(...caps, 1);
    const R = (r) => r.cap ? 5 + Math.sqrt(r.cap / maxCap) * 34 : 9;
    host.innerHTML = `<svg class="gv-bubble" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <line x1="${X(0)}" x2="${X(0)}" y1="${P / 2}" y2="${H - P}" class="gv-axis"/><line x1="${P}" x2="${W - P / 2}" y1="${Y(0)}" y2="${Y(0)}" class="gv-axis"/>
      <text x="${W - P}" y="${P}" class="gv-q" text-anchor="end">LEADING · up over 1Y and ${V.period.toUpperCase()}</text><text x="${P + 6}" y="${P}" class="gv-q">IMPROVING · down 1Y, up ${V.period.toUpperCase()}</text>
      <text x="${P + 6}" y="${H - P - 8}" class="gv-q">LAGGING · down on both</text><text x="${W - P}" y="${H - P - 8}" class="gv-q" text-anchor="end">WEAKENING · up 1Y, down ${V.period.toUpperCase()}</text>
      <text x="${W / 2}" y="${H - 10}" class="gv-al" text-anchor="middle">1-year change →</text><text x="14" y="${H / 2}" class="gv-al" transform="rotate(-90 14 ${H / 2})" text-anchor="middle">${V.period.toUpperCase()} change →</text>
      ${list.map((r, i) => `<g class="gv-b" data-i="${i}"><circle cx="${X(r.chg["1y"])}" cy="${Y(r.chg[V.period])}" r="${R(r)}" fill="${heat(r.chg[V.period], SC[V.period])}" fill-opacity=".72" stroke="#0b0e14"/>
        ${R(r) > 13 ? `<text x="${X(r.chg["1y"])}" y="${Y(r.chg[V.period]) + 4}" text-anchor="middle" class="gv-bt">${esc((r.flag || "") + " " + String(r.name).split(" (")[0].slice(0, 12))}</text>` : r.flag ? `<text x="${X(r.chg["1y"])}" y="${Y(r.chg[V.period]) + 4}" text-anchor="middle" class="gv-bt">${esc(r.flag)}</text>` : ""}</g>`).join("")}</svg>
      <div class="gm-src">Color = change over the chosen period. Size = market value where one exists. The axes stop at the 3rd and 97th percentile, so a few extreme moves do not squash the rest.</div>`;
    host._list = list;
  }
  function matrix(host) {
    const list = rows();
    const groups = {}; list.forEach((r) => (groups[r.region] = groups[r.region] || []).push(r));
    host.innerHTML = Object.entries(groups).map(([g, arr]) => `<div class="gv-mgroup"><div class="gm-mlabel">${esc(g)}</div><div class="gv-matrix" style="grid-template-columns:minmax(150px,1.6fr) repeat(${PER.length},minmax(54px,1fr))">
      <div class="gv-mh">Market</div>${PER.map(([, l]) => `<div class="gv-mh">${l}</div>`).join("")}
      ${arr.map((r) => { const i = host._idx = (host._idx || 0) + 1; (host._list = host._list || [])[i] = r; return `<div class="gv-mn" data-i="${i}">${esc(r.flag || "")} ${esc(r.name)}</div>${PER.map(([k]) => `<div class="gv-mc" data-i="${i}" style="${fill(heat(r.chg?.[k], SC[k]))}">${pct(r.chg?.[k])}</div>`).join("")}`; }).join("")}</div></div>`).join("");
  }
  // ---------------------------------------------------------------- shell
  function render() {
    const sec = $("#world-map"); if (!sec || (!V.data && V.view !== "countries")) return;
    const host = $("#gview-body"), map = V.view === "map";
    ["#gmap-canvas", ".gm-legend", "#gmap-macro"].forEach((s) => { const el = sec.querySelector(s); if (el) el.style.display = map ? "" : "none"; });
    sec.querySelectorAll(".gm-ctrls").forEach((el) => el.style.display = map ? "" : "none");
    $("#gview-filters").style.display = map || V.view === "countries" ? "none" : "";
    host.style.display = map ? "none" : ""; host._list = null; host._idx = 0;
    if (map) return window.WorldTreemap?.render();
    if (V.view === "countries") { if (window.WorldCountries) window.WorldCountries.render(host, V.data); else host.innerHTML = '<div class="mut" style="padding:30px">Loading every country…</div>'; return; }
    if (host.querySelector("#wc-root")) host.innerHTML = "";
    if (V.view === "board") board(host); else if (V.view === "bubble") bubble(host); else if (V.view === "matrix") matrix(host);
  }
  async function data() {
    try { const r = await fetch("/api/map", { credentials: "same-origin" }); const d = await r.json(); if (d.world) { V.data = d; render(); } else setTimeout(data, 1500); }
    catch (_) { setTimeout(data, 20000); }
  }
  function init() {
    const sec = $("#world-map"); if (!sec) return setTimeout(init, 500);
    if ($("#gview-tabs")) return;
    const tabs = document.createElement("div"); tabs.id = "gview-tabs"; tabs.className = "gv-tabs";
    tabs.innerHTML = seg("gv-view", V.view, [["countries", "🌍 Every country"], ["map", "Market map"], ["board", "World board"], ["bubble", "Bubble"], ["matrix", "Matrix"]]);
    const filt = document.createElement("div"); filt.id = "gview-filters"; filt.className = "gv-filters";
    filt.innerHTML = seg("gv-kind", V.kind, KINDS) + seg("gv-region", V.region, [["All", "All regions"], ["Americas", "Americas"], ["Europe", "Europe"], ["Asia-Pacific", "Asia-Pacific"], ["Middle East & Africa", "ME & Africa"], ["North America", "N. America"], ["Global", "Global"]]) +
      seg("gv-period", V.period, PER);
    const body = document.createElement("div"); body.id = "gview-body"; body.className = "gv-body";
    sec.querySelector(".gm-head").after(tabs, filt); sec.querySelector("#gmap-canvas").before(body);
    const bind = (id, key) => $("#" + id).addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; V[key] = b.dataset.v; store.set(key, V[key]);
      $("#" + id).querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); render(); });
    bind("gv-view", "view"); bind("gv-kind", "kind"); bind("gv-region", "region"); bind("gv-period", "period");
    body.addEventListener("mousemove", (e) => { if (e.target.closest("#wc-root")) return;  // the country map runs its own tooltips
      const t = e.target.closest("[data-i]"), list = body._list; const r = t && list ? list[+t.dataset.i] : null;
      if (r) window.WorldMap?.showTip(tip(r), e.clientX, e.clientY); else window.WorldMap?.hideTip(); });
    body.addEventListener("mouseleave", () => window.WorldMap?.hideTip());
    body.addEventListener("click", (e) => { const t = e.target.closest("[data-i]"), r = t && body._list ? body._list[+t.dataset.i] : null; if (r?.s) window.WorldMap?.load(r.s); });
    if (V.view === "countries") render();   // draws immediately; the market snapshot joins in when it lands
    data(); setInterval(data, 300000);
  }
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", () => setTimeout(init, 300)) : setTimeout(init, 300);
})();
