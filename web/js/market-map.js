// World Market Map. Copyright (C) 2026 Novid Atkinson, https://github.com/NovXog24. SPDX-License-Identifier: AGPL-3.0-or-later
/* Market map: a treemap of the world's large stocks and crypto, sized by value in US dollars, and an equal-tile
   board for metals, energy and farm goods. Hover for the numbers, click for the chart. */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const num = (v) => typeof v === "number" && isFinite(v);
  const store = { get(k, d) { try { const v = localStorage.getItem("gmap:" + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
                  set(k, v) { try { localStorage.setItem("gmap:" + k, JSON.stringify(v)); } catch (_) {} } };
  const G = { data: null, period: store.get("period", "1d"), group: store.get("group", "sector"), show: store.get("show", "all"), size: store.get("size", "cap"), timer: 0 };
  const SCALE = { "1d": 3, "1w": 6, "1m": 10, "3m": 15, ytd: 30, "1y": 40 };
  const STOPS = [[-1, [246, 53, 56]], [-0.66, [191, 64, 69]], [-0.33, [139, 68, 78]], [0, [65, 69, 84]], [0.33, [53, 118, 78]], [0.66, [47, 158, 79]], [1, [48, 204, 90]]];
  function color(v) {
    if (!num(v)) return "#2b2f3a";
    const x = Math.max(-1, Math.min(1, v / SCALE[G.period]));
    for (let i = 1; i < STOPS.length; i++) if (x <= STOPS[i][0]) { const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], t = (x - a) / (b - a);
      return `rgb(${ca.map((c, k) => Math.round(c + (cb[k] - c) * t)).join(",")})`; }
    return "rgb(48,204,90)";
  }
  const pct = (v) => num(v) ? (v > 0 ? "+" : "") + v.toFixed(2) + "%" : "—";
  const usd = (v) => !num(v) ? "—" : v >= 1e12 ? "$" + (v / 1e12).toFixed(2) + "T" : v >= 1e9 ? "$" + (v / 1e9).toFixed(1) + "B" : "$" + (v / 1e6).toFixed(0) + "M";
  // ---------------------------------------------------------------- squarified treemap (Bruls, Huizing & van Wijk)
  function squarify(items, x, y, w, h) {
    const total = items.reduce((s, i) => s + i.v, 0); if (!total || w <= 0 || h <= 0) return [];
    const scale = (w * h) / total, nodes = items.map((i) => ({ ...i, a: i.v * scale })).sort((a, b) => b.a - a.a), out = [];
    let row = [], rx = x, ry = y, rw = w, rh = h;
    const worst = (r, side) => { const s = r.reduce((t, n) => t + n.a, 0), mx = Math.max(...r.map((n) => n.a)), mn = Math.min(...r.map((n) => n.a));
      return Math.max(side * side * mx / (s * s), (s * s) / (side * side * mn)); };
    const lay = () => { const s = row.reduce((t, n) => t + n.a, 0);
      if (rw >= rh) { const cw = s / rh; let cy = ry; row.forEach((n) => { const nh = n.a / cw; out.push({ ...n, x: rx, y: cy, w: cw, h: nh }); cy += nh; }); rx += cw; rw -= cw; }
      else { const ch = s / rw; let cx = rx; row.forEach((n) => { const nw = n.a / ch; out.push({ ...n, x: cx, y: ry, w: nw, h: ch }); cx += nw; }); ry += ch; rh -= ch; } row = []; };
    for (const n of nodes) { const side = Math.min(rw, rh);
      if (!row.length || worst([...row, n], side) <= worst(row, side)) row.push(n); else { lay(); row.push(n); } }
    if (row.length) lay();
    return out;
  }
  // ---------------------------------------------------------------- build hierarchy
  function items() {
    const d = G.data; if (!d) return [];
    let all = [];
    if (G.show !== "crypto") all = all.concat(d.stocks.map((s) => ({ ...s, kind: "stock" })));
    if (G.show !== "stocks") all = all.concat(d.crypto.map((c) => ({ ...c, kind: "crypto", s: c.s, label: c.sym })));
    return all.map((i) => ({ ...i, v: G.size === "cap" ? Math.max(i.cap || 0, 1) : 1, chgNow: i.chg?.[G.period] }));
  }
  function keys(i) {
    if (G.group === "sector") return [i.sector, i.kind === "crypto" ? "Crypto" : i.region];
    if (G.group === "region") return [i.region, i.country];
    return [i.country, i.sector];
  }
  function nest(list) {
    const top = new Map();
    for (const i of list) { const [a, b] = keys(i); if (!top.has(a)) top.set(a, new Map()); const m = top.get(a); if (!m.has(b)) m.set(b, []); m.get(b).push(i); }
    return [...top].map(([name, subs]) => ({ name, v: [...subs.values()].flat().reduce((s, i) => s + i.v, 0),
      subs: [...subs].map(([n, arr]) => ({ name: n, v: arr.reduce((s, i) => s + i.v, 0), arr })) }));
  }
  // ---------------------------------------------------------------- render
  function render() {
    const host = $("#gmap-canvas"); if (!host || !G.data || !host.clientWidth) return;   // hidden: drawn when its tab opens
    const W = host.clientWidth, H = Math.max(560, Math.round(W * 0.56)); host.style.height = H + "px";
    const frag = document.createDocumentFragment();
    for (const g of squarify(nest(items()), 0, 0, W, H)) {
      const gh = g.h > 40 && g.w > 60 ? 17 : 0;
      const box = document.createElement("div"); box.className = "gm-group"; Object.assign(box.style, { left: g.x + "px", top: g.y + "px", width: g.w + "px", height: g.h + "px" });
      if (gh) box.innerHTML = `<div class="gm-glabel">${esc(g.name)}</div>`;
      frag.append(box);
      for (const s of squarify(g.subs, g.x + 1, g.y + gh + 1, g.w - 2, g.h - gh - 2)) {
        const sh = s.h > 46 && s.w > 70 && g.subs.length > 1 ? 13 : 0;
        if (sh) { const lab = document.createElement("div"); lab.className = "gm-slabel"; Object.assign(lab.style, { left: s.x + "px", top: s.y + "px", width: s.w + "px" }); lab.textContent = s.name; frag.append(lab); }
        for (const t of squarify(s.arr, s.x, s.y + sh, s.w, s.h - sh)) {
          const el = document.createElement("div"); el.className = "gm-tile"; if (t.s) { el.tabIndex = 0; el.setAttribute("role", "button"); el.setAttribute("aria-label", `${t.name}, ${pct(t.chgNow)}`); } el.dataset.k = t.kind; el.dataset.s = t.s || ""; el._d = t;
          Object.assign(el.style, { left: t.x + "px", top: t.y + "px", width: Math.max(0, t.w - 1) + "px", height: Math.max(0, t.h - 1) + "px", background: color(t.chgNow) });
          const area = t.w * t.h, lab = tileLabel(t), fs = Math.max(8, Math.min(30, Math.sqrt(area) / 4.2, (t.w - 6) / (lab.length * 0.62)));
          if (t.w > 26 && t.h > 16) el.innerHTML = `<b style="font-size:${fs}px">${esc(tileLabel(t))}</b>${t.h > fs * 2.4 && t.w > 40 ? `<span style="font-size:${Math.max(8, fs * 0.62)}px">${pct(t.chgNow)}</span>` : ""}`;
          frag.append(el);
        }
      }
    }
    host.replaceChildren(frag);
    renderMacro();
  }
  const shortSym = (s) => String(s || "").replace(/\.(L|DE|PA|AS|SW|CO|ST|MC|MI|T|HK|SS|SZ|TW|KS|NS|AX|TO|SA|MX|SR|JO|SI)$/, "").replace("-USD", "");
  const tileLabel = (t) => { const s = shortSym(t.s); return t.label || (/^\d+$/.test(s) || s.length > 6 ? t.name : s); };
  function renderMacro() {
    const host = $("#gmap-macro"); const groups = {};
    (G.data.macro || []).forEach((m) => (groups[m.group] = groups[m.group] || []).push(m));
    host.innerHTML = Object.entries(groups).map(([g, arr]) => `<div class="gm-mgroup"><div class="gm-mlabel">${esc(g)}</div><div class="gm-mtiles">${arr.map((m) =>
      `<div class="gm-mtile" tabindex="0" role="button" data-s="${esc(m.s)}" style="background:${color(m.chg?.[G.period])}"><b>${esc(m.name)}</b><span>${pct(m.chg?.[G.period])}</span></div>`).join("")}</div></div>`).join("");
    host.querySelectorAll(".gm-mtile").forEach((el, i) => { el._d = { ...G.data.macro.find((m) => m.s === el.dataset.s), kind: "macro" }; });
  }
  function tipHtml(d) {
    const per = ["1d", "1w", "1m", "3m", "ytd", "1y"];
    return `<b>${esc(d.name)}</b> <span class="mut">${esc(d.s || d.sym || "")}</span><br>` +
      (d.kind === "macro" ? esc(d.group) : `${esc(d.country)} · ${esc(d.sector)}<br>Market cap <b>${usd(d.cap)}</b>`) +
      `<br>Last <b>${num(d.last) ? d.last.toLocaleString(undefined, { maximumFractionDigits: d.last < 10 ? 4 : 2 }) : "—"}</b> ${esc(d.currency || "")}` +
      `<table class="gm-tt">${per.map((p) => `<tr><td>${p.toUpperCase()}</td><td style="color:${num(d.chg?.[p]) ? (d.chg[p] >= 0 ? "#35c27a" : "#f0525c") : "#8a93a6"}">${pct(d.chg?.[p])}</td></tr>`).join("")}</table>` +
      (d.kind === "crypto" && !d.history_verified ? '<div class="mut">Only 24h change verified for this coin</div>' : "") +
      (d.s ? '<div class="mut">Click for the chart</div>' : "");
  }
  async function load() {
    const st = $("#gmap-status");
    try {
      const r = await fetch("/api/map", { credentials: "same-origin" }); const d = await r.json();
      if (!r.ok) throw new Error(d.detail || r.status);
      if (!d.stocks) { st.textContent = d.message || "Building…"; clearTimeout(G.timer); G.timer = setTimeout(load, 1500); return; }
      G.data = d; render();
      const c = d.coverage;
      st.textContent = `${c.stocks} stocks · ${c.crypto} crypto · ${c.macro} macro · ${Object.keys(d.fx_to_usd).length - 1} currencies → USD · updated ${Math.round((d.age_seconds || 0) / 60)} min ago${d.building ? " · refreshing…" : ""}`;
      $("#gmap-src").textContent = d.sources + (c.missing?.length ? ` Missing today: ${c.missing.join(", ")}.` : "");
      clearTimeout(G.timer); G.timer = setTimeout(load, d.building ? 15000 : 300000);
    } catch (e) { st.textContent = "Map unavailable: " + e.message; G.timer = setTimeout(load, 30000); }
  }
  function seg(id, key, opts) {
    return `<div class="gm-seg" id="${id}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${G[key] === v}">${l}</button>`).join("")}</div>`;
  }
  function init() {
    if ($("#world-map")) return;
    const sec = document.createElement("section"); sec.id = "world-map"; sec.className = "gm"; sec.setAttribute("aria-label", "Global market map");
    sec.innerHTML = `<div class="gm-head"><div><div class="gm-eyebrow">WORLD MARKET MAP</div><h1>World markets</h1><div class="gm-status" id="gmap-status">Loading…</div></div>
      <div class="gm-ctrls">${seg("gm-period", "period", [["1d", "1D"], ["1w", "1W"], ["1m", "1M"], ["3m", "3M"], ["ytd", "YTD"], ["1y", "1Y"]])}
      ${seg("gm-group", "group", [["sector", "Sector"], ["region", "Region"], ["country", "Country"]])}
      ${seg("gm-show", "show", [["all", "All"], ["stocks", "Stocks"], ["crypto", "Crypto"]])}
      ${seg("gm-size", "size", [["cap", "Market cap"], ["equal", "Equal"]])}</div></div>
      <div class="gm-canvas" id="gmap-canvas"></div>
      <div class="gm-legend">${[-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map((x) => `<span data-x="${x}"></span>`).join("")}</div>
      <div class="gm-macro" id="gmap-macro"></div><div class="gm-src" id="gmap-src"></div>`;
    $("main").append(sec);
    const legend = () => sec.querySelectorAll(".gm-legend span").forEach((s) => { const v = +s.dataset.x * SCALE[G.period]; s.style.background = color(v); s.textContent = pct(v).replace(".00", ""); });
    legend();
    sec.querySelectorAll(".gm-seg").forEach((g) => g.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return;
      const key = { "gm-period": "period", "gm-group": "group", "gm-show": "show", "gm-size": "size" }[g.id]; G[key] = b.dataset.v; store.set(key, G[key]);
      g.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); legend(); render(); }));
    sec.addEventListener("mousemove", (e) => { if (e.target.closest("#gview-body")) return;  // the other views run their own tooltips
      const t = e.target.closest(".gm-tile,.gm-mtile"); const T = window.WorldMap;
      if (t && t._d && T) T.showTip(tipHtml(t._d), e.clientX, e.clientY); else T?.hideTip(); });
    sec.addEventListener("mouseleave", () => window.WorldMap?.hideTip());
    sec.addEventListener("click", (e) => { const t = e.target.closest(".gm-tile,.gm-mtile"); if (t?.dataset.s && window.WorldMap) window.WorldMap.load(t.dataset.s); });
    let rz = 0; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(render, 150); });
    load();
  }
  window.WorldTreemap = { render };
  const boot = () => setTimeout(init, 0);
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", boot) : boot();
})();
