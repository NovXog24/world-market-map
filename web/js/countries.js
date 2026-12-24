// World Market Map. Copyright (C) 2026 Novid Atkinson, https://github.com/NovXog24. SPDX-License-Identifier: AGPL-3.0-or-later
/* Every country. A real world map of all 250 countries & territories (ISO 3166), North Korea included.
   Shapes: Natural Earth (world-atlas 2.0.2, vendored). Facts: /api/countries (World Bank, exchange rates, sanctions,
   curated official estimates). Live stock indexes + currencies join in from the market snapshot by flag → ISO code.
   Hover = value + year + source. Click = full dossier. Search, zoom, pan, and an A–Z table of every country below.
   */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const num = (v) => typeof v === "number" && isFinite(v);
  const store = { get(k, d) { try { const v = localStorage.getItem("wc:" + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
                  set(k, v) { try { localStorage.setItem("wc:" + k, JSON.stringify(v)); } catch (_) {} } };
  const W = { data: null, topo: null, feats: null, byIso: {}, mkt: {}, fxFeed: {}, metric: store.get("metric", "growth"), sel: store.get("sel", null),
              region: store.get("region", "All"), sort: store.get("sort", ["name", 1]), q: "", k: 1, tx: 0, ty: 0, size: null, loading: false };
  const NO_ID = { Kosovo: "UNK", Somaliland: "SOM", "N. Cyprus": "CYP", "Indian Ocean Ter.": "CXR" };
  const NO_ID_NOTE = { Somaliland: "Somaliland — self-declared, internationally counted as part of Somalia",
                       "N. Cyprus": "Northern Cyprus — recognized only by Turkey; counted as part of Cyprus", "Siachen Glacier": "Siachen Glacier — disputed (India / Pakistan)" };

  // ---------------------------------------------------------------- formatting
  const pct = (v, d = 1) => num(v) ? (v > 0 ? "+" : "") + v.toFixed(d) + "%" : "—";
  const big = (v) => !num(v) ? "—" : Math.abs(v) >= 1e12 ? (v / 1e12).toFixed(2) + "T" : Math.abs(v) >= 1e9 ? (v / 1e9).toFixed(1) + "B" :
    Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + "M" : Math.abs(v) >= 1e4 ? (v / 1e3).toFixed(0) + "K" : v.toLocaleString(undefined, { maximumFractionDigits: 1 });
  const usd = (v) => num(v) ? "$" + big(v) : "—";
  const fmtUnit = (v, unit) => !num(v) ? "—" : unit === "usd" ? usd(v) : unit === "pct" ? v.toFixed(1) + "%" : unit === "years" ? v.toFixed(1) + " yrs" : big(v);
  const flagIso = (flag) => { const cps = [...String(flag || "")].map((c) => c.codePointAt(0)).filter((c) => c >= 0x1f1e6 && c <= 0x1f1ff);
    return cps.length === 2 ? String.fromCharCode(cps[0] - 0x1f1e6 + 65, cps[1] - 0x1f1e6 + 65) : null; };
  const tone = (v) => num(v) ? (v >= 0 ? "#35c27a" : "#f0525c") : "#8a93a6";

  // ---------------------------------------------------------------- colors
  const mix = (a, b, t) => `rgb(${a.map((c, i) => Math.round(c + (b[i] - c) * Math.max(0, Math.min(1, t)))).join(",")})`;
  const NONE = "#2a2f3b", MID = [65, 69, 84], UP = [48, 204, 90], DN = [246, 53, 56];
  const div = (x) => !num(x) ? NONE : x >= 0 ? mix(MID, UP, x) : mix(MID, DN, -x);             // x in [-1, 1]
  const SEQ = [[24, 36, 64], [40, 96, 170], [96, 182, 255], [210, 240, 255]];
  const seq = (t) => { if (!num(t)) return NONE; t = Math.max(0, Math.min(1, t)) * (SEQ.length - 1); const i = Math.min(SEQ.length - 2, Math.floor(t)); return mix(SEQ[i], SEQ[i + 1], t - i); };
  const logT = (v, lo, hi) => num(v) && v > 0 ? (Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)) : NaN;
  const SANC = { comprehensive: ["#f63538", "Full US embargo"], regional: ["#e0603a", "Embargo on some regions"], broad: ["#e08a3a", "Broad US sanctions"],
                 targeted: ["#c9a227", "Targeted US sanctions"], un: ["#8e6bbf", "UN sanctions only"] };
  const econ = (r, k) => r?.econ?.[k]?.v;
  // black or white, whichever reads better on a heat color (#rrggbb or rgb())
  const inkOn = (c) => { const p = c[0] === "#" ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : (c.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number);
    const l = p.map((x) => (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2] > 0.179 ? "#000000" : "#ffffff"; };
  const cell = (m, r, v) => (m.cat ? v : num(v)) ? `background:${colorOf(r)};color:${inkOn(colorOf(r))}` : "background:transparent";
  const mktRow = (r) => (W.mkt[r?.iso2] || [])[0];
  const fxRow = (r) => (r?.currencies || []).map((c) => W.fxFeed[c.code]).find(Boolean);
  const fxMove = (r) => { const f = fxRow(r); if (num(f?.chg?.["1m"])) return f.chg["1m"]; return (r?.fx || []).map((x) => x.moves?.["1m"]).find(num); };
  const sancKey = (r) => r?.sanctions ? (r.sanctions.us || (r.sanctions.un ? "un" : null)) : null;
  const METRICS = {
    growth: { label: "Growth", long: "GDP growth (latest year)", v: (r) => econ(r, "growth"), c: (v) => div(v / 6), lo: "−6%", hi: "+6%", fmt: (v) => pct(v), year: "growth", note: "Green = growing faster." },
    inflation: { label: "Inflation", long: "Consumer price inflation", v: (r) => econ(r, "inflation"), c: (v) => div(-(v - 2.5) / 10), lo: "≈2% (green)", hi: "12%+ (red)", fmt: (v) => pct(v), year: "inflation", note: "Green ≈ stable prices near 2%; red = high inflation." },
    gdp: { label: "Economy", long: "GDP, US dollars", v: (r) => econ(r, "gdp"), c: (v) => seq(logT(v, 1e8, 3e13)), lo: "$100M", hi: "$30T", fmt: usd, year: "gdp", seq: true, note: "Brighter = bigger economy (log scale)." },
    gdp_pc: { label: "Income/person", long: "GDP per person, US dollars", v: (r) => econ(r, "gdp_pc"), c: (v) => seq(logT(v, 300, 120000)), lo: "$300", hi: "$120K", fmt: usd, year: "gdp_pc", seq: true, note: "Brighter = richer per person (log scale)." },
    population: { label: "Population", long: "Population", v: (r) => econ(r, "population"), c: (v) => seq(logT(v, 1e4, 1.5e9)), lo: "10K", hi: "1.5B", fmt: big, year: "population", seq: true, note: "Brighter = more people (log scale)." },
    unemployment: { label: "Jobless", long: "Unemployment rate", v: (r) => econ(r, "unemployment"), c: (v) => div(-(v - 5) / 10), lo: "low (green)", hi: "15%+ (red)", fmt: (v) => num(v) ? v.toFixed(1) + "%" : "—", year: "unemployment", note: "Green = low unemployment." },
    debt: { label: "Gov. debt", long: "Central government debt, % of GDP", v: (r) => econ(r, "debt"), c: (v) => div(-(v - 60) / 80), lo: "low", hi: "140%+", fmt: (v) => num(v) ? v.toFixed(0) + "%" : "—", year: "debt", note: "Central government only (World Bank series) — total public debt is often much higher. Many countries don't report this." },
    market: { label: "Stocks today", long: "Main stock index, today", v: (r) => mktRow(r)?.chg?.["1d"], c: (v) => div(v / 3), lo: "−3%", hi: "+3%", fmt: (v) => pct(v, 2), note: "From the market map. Gray = no index in the feed." },
    fx: { label: "Currency 1M", long: "Currency vs US dollar, 1 month", v: fxMove, c: (v) => div(v / 5), lo: "weaker", hi: "stronger", fmt: (v) => pct(v, 2), note: "Green = currency gained on the dollar over a month." },
    sanctions: { label: "Sanctions", long: "US / UN sanctions programs", v: (r) => sancKey(r), c: (v) => v ? SANC[v][0] : "#3a4252", cat: true, fmt: (v) => v ? SANC[v][1] : "None", note: "Country-level programs only. Source: US Treasury OFAC, UN Security Council." },
    coverage: { label: "Data coverage", long: "How much official data exists", v: (r) => num(r?.coverage) ? r.coverage * 100 : NaN, c: (v) => seq(v / 100), lo: "0%", hi: "100%", fmt: (v) => num(v) ? v.toFixed(0) + "% of indicators" : "—", seq: true, note: "Dark = statistics are scarce (closed economies, territories)." },
  };
  const metric = () => METRICS[W.metric] || METRICS.growth;
  const valueOf = (r) => metric().v(r);
  const colorOf = (r) => { const m = metric(), v = m.v(r); return m.cat ? m.c(v) : num(v) ? m.c(v) : NONE; };

  // ---------------------------------------------------------------- data
  function joinMarkets(snap) {                       // live index + currency rows from /map, matched by flag → ISO2 / currency code
    W.mkt = {}; W.fxFeed = {};
    for (const r of snap?.world || []) {
      if (r.kind === "Stock market") { const iso = flagIso(r.flag); if (iso) (W.mkt[iso] = W.mkt[iso] || []).push(r); }
      else if (r.kind === "Currency vs USD") { const m = /\(([A-Z]{3})\)\s*$/.exec(r.name || ""); if (m) W.fxFeed[m[1]] = r; }
    }
  }
  async function loadData() {
    if (W.loading) return; W.loading = true;
    try {
      const r = await fetch("/api/countries", { credentials: "same-origin" }); const d = await r.json();
      if (d.countries) { W.data = d; W.byIso = Object.fromEntries(d.countries.map((c) => [c.iso3, c])); paint(); }
      if (d.pending || d.refreshing) setTimeout(loadData, 15000);
    } catch (_) { setTimeout(loadData, 20000); }
    W.loading = false;
  }
  async function loadTopo() {
    if (W.topo) return W.topo;
    const r = await fetch("/vendor/world/countries-50m.json"); W.topo = await r.json();
    W.feats = window.topojson.feature(W.topo, W.topo.objects.countries).features;
    return W.topo;
  }
  const isoOfFeat = (f) => { if (f.id && W.data) { const hit = W.data.countries.find((c) => c.ccn3 === f.id); if (hit) return hit.iso3; } return NO_ID[f.properties?.name] || null; };

  // ---------------------------------------------------------------- map
  function mountMap(root) {
    const box = $("#wc-map", root), w = Math.max(320, box.clientWidth || 900), h = Math.round(w * 0.52);
    const proj = window.d3.geoNaturalEarth1().fitExtent([[6, 6], [w - 6, h - 6]], { type: "Sphere" }), path = window.d3.geoPath(proj);
    W.size = { w, h, proj, path };
    const featIso = new Set(), parts = [];
    for (const f of W.feats) {
      const iso = isoOfFeat(f); if (iso) featIso.add(iso); f._iso = iso;
      parts.push(`<path class="wc-c" d="${path(f)}" data-c="${esc(iso || "")}" data-n="${esc(f.properties?.name || "")}"></path>`);
    }
    const dots = (W.data?.countries || []).filter((c) => !featIso.has(c.iso3) && num(c.lat) && num(c.lng)).map((c) => {
      const p = proj([c.lng, c.lat]); return p ? `<circle class="wc-dot" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.2" data-c="${c.iso3}"></circle>` : ""; });
    W.dotCount = dots.filter(Boolean).length; W.shapeCount = featIso.size;
    box.innerHTML = `<svg id="wc-svg" viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="World map of every country">
      <path class="wc-sphere" d="${path({ type: "Sphere" })}"></path><g id="wc-g">${parts.join("")}<g id="wc-dots">${dots.join("")}</g></g></svg>
      <div class="wc-hint">Pinch or ⌘-scroll to zoom · drag to move · click a country</div>
      <div class="wc-zoom"><button type="button" data-z="in" aria-label="Zoom in">+</button><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="reset" aria-label="Reset view">⟲</button></div>`;
    const panel = $("#wc-panel"); if (panel) panel.style.maxHeight = window.innerWidth >= 900 ? box.offsetHeight + "px" : "";  // panel matches the map: no dead gap
    bindMap(box); applyZoom(); paint();
  }
  function applyZoom() {
    const g = $("#wc-g"); if (!g) return;
    g.setAttribute("transform", `translate(${W.tx.toFixed(2)},${W.ty.toFixed(2)}) scale(${W.k.toFixed(4)})`);
    document.querySelectorAll("#wc-dots circle").forEach((c) => c.setAttribute("r", (3.6 / W.k).toFixed(3)));
  }
  function zoomAt(f, cx, cy) {
    const k = Math.max(1, Math.min(24, W.k * f)); if (k === 1) { W.k = 1; W.tx = 0; W.ty = 0; return applyZoom(); }
    W.tx = cx - (cx - W.tx) * (k / W.k); W.ty = cy - (cy - W.ty) * (k / W.k); W.k = k; applyZoom();
  }
  function zoomTo(iso) {
    const s = W.size; if (!s) return;
    const f = W.feats.find((x) => x._iso === iso && !NO_ID_NOTE[x.properties?.name]), c = W.byIso[iso];
    let b = f ? s.path.bounds(f) : null;
    if (!b && c && num(c.lat)) { const p = s.proj([c.lng, c.lat]); if (p) b = [[p[0] - 12, p[1] - 12], [p[0] + 12, p[1] + 12]]; }
    if (!b || !b.every((p) => p.every(num))) return;
    const dx = b[1][0] - b[0][0], dy = b[1][1] - b[0][1], cx = (b[0][0] + b[1][0]) / 2, cy = (b[0][1] + b[1][1]) / 2;
    const k = Math.max(1, Math.min(24, 0.7 / Math.max(dx / s.w, dy / s.h)));
    W.k = k; W.tx = s.w / 2 - k * cx; W.ty = s.h / 2 - k * cy; applyZoom();
  }
  function svgPoint(e) { const svg = $("#wc-svg"), r = svg.getBoundingClientRect(); return [(e.clientX - r.left) * (W.size.w / r.width), (e.clientY - r.top) * (W.size.h / r.height)]; }
  function bindMap(box) {
    const svg = $("#wc-svg", box); let drag = null;
    // Plain scrolling keeps scrolling the page; pinch (trackpad sends ctrlKey) or ⌘/Ctrl + scroll zooms the map.
    svg.addEventListener("wheel", (e) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const [x, y] = svgPoint(e);
      zoomAt(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 120), x, y); }, { passive: false });
    svg.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, tx: W.tx, ty: W.ty, moved: false }; });
    window.addEventListener("pointerup", () => { setTimeout(() => { drag = null; }, 0); });
    svg.addEventListener("pointermove", (e) => {
      if (drag && (e.buttons & 1)) { const r = svg.getBoundingClientRect(), sx = W.size.w / r.width, dx = (e.clientX - drag.x) * sx, dy = (e.clientY - drag.y) * sx;
        if (Math.abs(dx) + Math.abs(dy) > 4) { drag.moved = true; W.tx = drag.tx + dx; W.ty = drag.ty + dy; applyZoom(); window.WorldMap?.hideTip(); return; } }
      const t = e.target.closest("[data-c],[data-n]"); if (!t) return window.WorldMap?.hideTip();
      window.WorldMap?.showTip(tipHtml(t.dataset.c, t.dataset.n), e.clientX, e.clientY);
    });
    svg.addEventListener("mouseleave", () => window.WorldMap?.hideTip());
    svg.addEventListener("click", (e) => { if (drag?.moved) return; const t = e.target.closest("[data-c]"); if (t?.dataset.c) select(t.dataset.c, false); });
    $(".wc-zoom", box).addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.z === "reset") { W.k = 1; W.tx = 0; W.ty = 0; applyZoom(); } else zoomAt(b.dataset.z === "in" ? 1.6 : 0.625, W.size.w / 2, W.size.h / 2); });
  }
  function tipHtml(iso, featName) {
    const r = W.byIso[iso], m = metric();
    if (!r) return `<b>${esc(NO_ID_NOTE[featName] || featName || "Unknown area")}</b>`;
    const v = m.v(r), y = m.year && r.econ?.[m.year], src = y?.src ? ` · <i>${esc(y.src)}</i>` : "";
    const extra = NO_ID_NOTE[featName] ? `<br><span class="mut">${esc(NO_ID_NOTE[featName])}</span>` : "";
    return `<span style="font-size:15px">${esc(r.flag)}</span> <b>${esc(r.name)}</b> <span class="mut">${esc(r.subregion || r.region || "")}</span>${extra}` +
      `<br>${esc(m.long)}: <b style="color:${m.seq || (!m.cat && !num(v)) ? "#cfe6ff" : inkOn(colorOf(r)) === "#ffffff" && !m.cat && Math.abs(v) < 2 ? "#e8edf6" : colorOf(r)}">${esc(m.fmt(v))}</b>` +
      (y?.y ? ` <span class="mut">(${esc(y.y)})</span>` : "") + src + (r.sanctions ? `<br><span style="color:${SANC[sancKey(r)][0]}">● ${esc(SANC[sancKey(r)][1])}${r.sanctions.un && r.sanctions.us ? " + UN" : ""}</span>` : "") +
      `<div class="mut">Click for everything on ${esc(r.name)}</div>`;
  }
  function paint() {
    const root = $("#wc-root"); if (!root || !W.data) return;
    root.querySelectorAll("#wc-g [data-c]").forEach((el) => { const r = W.byIso[el.dataset.c]; el.style.fill = r ? colorOf(r) : "#20242e";
      el.classList.toggle("on", !!W.sel && el.dataset.c === W.sel); });
    legend(); header(); table(); if (W.sel) dossier(W.sel);
  }

  // ---------------------------------------------------------------- legend, header, table
  function legend() {
    const el = $("#wc-legend"); if (!el) return; const m = metric(), all = W.data.countries, have = all.filter((r) => m.cat ? true : num(m.v(r))).length;
    const bar = m.cat ? Object.entries(SANC).map(([, [c, l]]) => `<span class="wc-key"><i style="background:${c}"></i>${esc(l)}</span>`).join("") + '<span class="wc-key"><i style="background:#3a4252"></i>None</span>'
      : `<span class="mut">${esc(m.lo)}</span><span class="wc-ramp" style="background:linear-gradient(90deg,${m.seq ? [0, .33, .66, 1].map(seq).join(",") : [div(-1), div(-.5), div(0), div(.5), div(1)].join(",")})"></span><span class="mut">${esc(m.hi)}</span>` +
        `<span class="wc-key"><i style="background:${NONE}"></i>no data</span>`;
    el.innerHTML = `${bar}<span class="mut wc-cov">${m.cat ? esc(m.note) : `${have} of ${all.length} have this · ${esc(m.note)}`}</span>`;
  }
  function header() {
    const el = $("#wc-stats"); if (!el) return; const d = W.data, h = d.health || {};
    const econN = d.countries.filter((r) => num(econ(r, "gdp"))).length, sanc = d.countries.filter((r) => r.sanctions).length;
    const when = h.wb_at ? new Date(h.wb_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : null;
    el.innerHTML = `<div><b>${d.count}</b><span>countries &amp; territories</span></div><div><b>${W.shapeCount ?? "…"}</b><span>shapes + ${W.dotCount ?? "…"} small-island dots</span></div>` +
      `<div><b>${econN}</b><span>with GDP figures</span></div><div><b>${Object.keys(W.mkt).length}</b><span>with a live stock index</span></div><div><b>${sanc}</b><span>under US/UN sanctions programs</span></div>` +
      `<div><b>${when ? esc(when) : d.pending ? "loading" : "—"}</b><span>${d.refreshing ? "refreshing now" : "economy data checked"}</span></div>`;
  }
  const REGIONS = ["All", "Africa", "Americas", "Asia", "Europe", "Oceania", "Antarctic"];
  function rowsFiltered() {
    const q = W.q.trim().toLowerCase(), m = metric();
    let list = W.data.countries.filter((r) => (W.region === "All" || r.region === W.region) &&
      (!q || r.name.toLowerCase().includes(q) || r.iso3.toLowerCase() === q || (r.official || "").toLowerCase().includes(q) || (r.capital || "").toLowerCase().includes(q)));
    const [k, dir] = W.sort, val = (r) => k === "name" ? r.name : k === "region" ? (r.subregion || r.region || "") : k === "metric" ? (m.cat ? (sancKey(r) ? Object.keys(SANC).indexOf(sancKey(r)) : 99) : m.v(r)) : econ(r, k);
    return list.sort((a, b) => { const x = val(a), y = val(b);
      if (typeof x === "string" || typeof y === "string") return String(x ?? "").localeCompare(String(y ?? "")) * dir;
      const nx = num(x), ny = num(y); if (!nx && !ny) return a.name.localeCompare(b.name); if (!nx) return 1; if (!ny) return -1; return (x - y) * dir; });
  }
  function table() {
    const el = $("#wc-table"); if (!el) return; const m = metric(), list = rowsFiltered();
    const th = (k, l, cls = "") => `<th data-sort="${k}" class="${cls}${W.sort[0] === k ? " on" : ""}">${l}${W.sort[0] === k ? (W.sort[1] > 0 ? " ▲" : " ▼") : ""}</th>`;
    const COLS = [["growth", "Growth", "wc-hide-s", (r) => `<span style="color:${tone(econ(r, "growth"))}">${pct(econ(r, "growth"))}</span>`],
      ["inflation", "Inflation", "wc-hide-s", (r) => num(econ(r, "inflation")) ? econ(r, "inflation").toFixed(1) + "%" : "—"],
      ["gdp", "GDP", "wc-hide-s", (r) => usd(econ(r, "gdp"))], ["population", "People", "wc-hide-m", (r) => big(econ(r, "population"))]].filter(([k]) => k !== W.metric);
    el.innerHTML = `<div class="wc-tcount mut">${list.length} shown${W.q || W.region !== "All" ? ` of ${W.data.count}` : ""} · click a header to sort · click a row for the full dossier</div>
      <div class="wc-tscroll"><table class="gv-table wc-t"><thead><tr>${th("name", "Country")}${th("region", "Region", "wc-hide-s")}${th("metric", esc(m.label))}
      ${COLS.map(([k, l, cls]) => th(k, l, cls)).join("")}<th class="wc-hide-m">Stocks</th><th>Flags</th></tr></thead><tbody>
      ${list.map((r) => { const mk = mktRow(r), mv = m.v(r);
        return `<tr tabindex="0" data-c="${r.iso3}" class="${r.iso3 === W.sel ? "on" : ""}"><td><span class="gv-flag">${esc(r.flag)}</span><b>${esc(r.name)}</b><div class="mut">${esc(r.capital || "")}</div></td>
        <td class="mut wc-hide-s">${esc(r.subregion || r.region || "")}</td><td style="${cell(m, r, mv)}">${esc(m.fmt(mv))}</td>
        ${COLS.map(([, , cls, f]) => `<td class="${cls}">${f(r)}</td>`).join("")}
        <td class="wc-hide-m">${mk ? `<span style="color:${tone(mk.chg?.["1d"])}">${pct(mk.chg?.["1d"], 2)}</span>` : r.market?.exchange === false ? '<span class="mut">none</span>' : '<span class="mut">—</span>'}</td>
        <td>${r.sanctions ? `<span class="wc-badge" style="background:${SANC[sancKey(r)][0]};color:${inkOn(SANC[sancKey(r)][0])}">${sancKey(r) === "un" ? "UN" : "US"}${r.sanctions.un && r.sanctions.us ? "+UN" : ""}</span>` : ""}${r.parent ? '<span class="wc-badge wc-ter">territory</span>' : ""}${r.independent === false && !r.parent ? '<span class="wc-badge wc-ter">dependency</span>' : ""}</td></tr>`; }).join("")}
      </tbody></table></div>`;
    el.querySelectorAll("th[data-sort]").forEach((h) => h.onclick = () => { const k = h.dataset.sort; W.sort = [k, W.sort[0] === k ? -W.sort[1] : (k === "name" || k === "region" ? 1 : -1)]; store.set("sort", W.sort); table(); });
  }

  // ---------------------------------------------------------------- dossier (everything on one country)
  function dossier(iso) {
    const el = $("#wc-panel"), r = W.byIso[iso]; if (!el) return;
    if (!r) { el.innerHTML = '<div class="wc-empty"><b>Click any country</b><span class="mut">or search — all 250 are here, North Korea included.</span></div>'; return; }
    const S = window.WorldMap, inds = W.data.indicators || [], parent = r.parent && W.byIso[r.parent];
    const chip = (t) => `<span class="wc-chip">${t}</span>`;
    const status = r.parent ? `Territory of ${parent ? `<a href="#" data-go="${parent.iso3}">${esc(parent.name)}</a>` : esc(r.parent)}` : r.un_member ? "UN member" : r.independent ? "Not a UN member" : "Dependency / special status";
    const mk = W.mkt[r.iso2] || [];
    const per = [["1d", "1D"], ["1m", "1M"], ["1y", "1Y"]];
    const markets = mk.length ? mk.map((x) => `<div class="wc-mrow"><div><b>${esc(x.name)}</b><div class="mut">${num(x.last) ? x.last.toLocaleString(undefined, { maximumFractionDigits: 2 }) : "—"}</div></div>
        <div>${per.map(([k, l]) => `${l} <b style="color:${tone(x.chg?.[k])}">${pct(x.chg?.[k])}</b>`).join(" · ")}</div>
        ${x.s ? `<button type="button" class="wc-btn" data-load="${esc(x.s)}">Chart</button>` : ""}</div>`).join("")
      : `<div class="mut">${r.market?.note ? esc(r.market.note) : r.market?.exchange ? `Has a stock exchange (${big(r.market.listed)} listed companies, World Bank) — no index in this map's feed yet.` : "No stock index in this map's feed."}</div>`;
    const fx = (r.fx || []).map((f) => { const feed = W.fxFeed[f.code], mv = feed?.chg || f.moves || {};
      const rate = num(feed?.per_usd) ? feed.per_usd : f.per_usd;
      return `<div class="wc-mrow"><div><b>${esc(f.code)}</b> <span class="mut">${esc(f.name || "")}</span><div>${num(rate) ? `1 USD = <b>${rate.toLocaleString(undefined, { maximumSignificantDigits: 6 })}</b> ${esc(f.code)}` : '<span class="mut">No market rate published</span>'}</div></div>
        <div>${per.map(([k, l]) => num(mv[k]) ? `${l} <b style="color:${tone(mv[k])}">${pct(mv[k], 2)}</b>` : "").filter(Boolean).join(" · ") || (num(rate) ? '<span class="mut">moves build up daily</span>' : "")}</div>
        ${feed?.s ? `<button type="button" class="wc-btn" data-load="${esc(feed.s)}">Chart</button>` : ""}</div>`; }).join("") || '<div class="mut">No currency of its own.</div>';
    const eco = inds.map((i) => { const e = r.econ?.[i.key];
      return `<tr><td>${esc(i.label)}</td><td><b>${e ? esc(fmtUnit(e.v, i.unit)) : '<span class="mut">not published</span>'}</b></td><td class="mut">${e ? esc(e.y) + (e.src ? ` · ${esc(e.src)}` : " · World Bank") : ""}</td></tr>`; }).join("");
    const sanc = r.sanctions ? `<div class="wc-sanc" style="border-color:${SANC[sancKey(r)][0]}"><b style="color:${SANC[sancKey(r)][0]}">${esc(r.sanctions.us ? SANC[r.sanctions.us][1] : "")}${r.sanctions.us && r.sanctions.un ? " · " : ""}${r.sanctions.un ? "UN Security Council sanctions" : ""}</b>
        ${r.sanctions.note ? `<div>${esc(r.sanctions.note)}</div>` : ""}<div class="mut"><a href="${esc(r.sanctions.source)}" target="_blank" rel="noopener">US Treasury OFAC programs</a> — check before any dealings.</div></div>` : '<div class="mut">No country-level US or UN sanctions program.</div>';
    const borders = (r.borders || []).map((b) => W.byIso[b]).filter(Boolean);
    el.innerHTML = `<div class="wc-dh"><span class="wc-bigflag">${esc(r.flag)}</span><div><h3>${esc(r.name)}</h3><div class="mut">${esc(r.official || "")}</div></div><button type="button" class="wc-x" aria-label="Close">×</button></div>
      <div class="wc-chips">${chip(esc(r.subregion || r.region || ""))}${r.capital ? chip("Capital " + esc(r.capital)) : ""}${chip(status)}${r.landlocked ? chip("Landlocked") : ""}</div>
      ${(r.notes || []).length ? `<ul class="wc-notes">${r.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
      <h4>Stock market</h4>${markets}
      <h4>Currency</h4>${fx}
      <h4>Sanctions</h4>${sanc}
      <h4>Economy</h4><table class="wc-eco">${eco}</table>
      <h4>Facts</h4><table class="wc-eco">
        <tr><td>Population</td><td><b>${big(econ(r, "population"))}</b></td><td class="mut">${r.econ?.population ? esc(r.econ.population.y) : ""}</td></tr>
        <tr><td>Area</td><td><b>${num(r.area_km2) ? r.area_km2.toLocaleString() + " km²" : "—"}</b></td><td></td></tr>
        <tr><td>Languages</td><td colspan="2">${esc((r.languages || []).join(", ") || "—")}</td></tr>
        <tr><td>People</td><td colspan="2">${esc(r.demonym || "—")}</td></tr>
        <tr><td>Calling code · web</td><td colspan="2">${esc(r.calling || "—")} · ${esc(r.tld || "—")}</td></tr>
        <tr><td>ISO codes</td><td colspan="2">${esc(r.iso3)} · ${esc(r.iso2)} · ${esc(r.ccn3)}</td></tr></table>
      ${borders.length ? `<h4>Borders (${borders.length})</h4><div class="wc-chips">${borders.map((b) => `<a href="#" class="wc-chip" data-go="${b.iso3}">${esc(b.flag)} ${esc(b.name)}</a>`).join("")}</div>` : ""}
      ${(r.sources || []).length ? `<div class="gm-src">${r.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join(" · ")}</div>` : ""}`;
    el.querySelector(".wc-x").onclick = () => select(null);
    el.querySelectorAll("[data-go]").forEach((a) => a.onclick = (e) => { e.preventDefault(); select(a.dataset.go, true); });
    el.querySelectorAll("[data-load]").forEach((b) => b.onclick = () => S?.load(b.dataset.load));
  }
  function select(iso, zoom) {
    W.sel = iso; store.set("sel", iso);
    document.querySelectorAll("#wc-g [data-c]").forEach((el) => el.classList.toggle("on", !!iso && el.dataset.c === iso));
    document.querySelectorAll("#wc-table tr[data-c]").forEach((el) => el.classList.toggle("on", el.dataset.c === iso));
    dossier(iso); if (iso && zoom) zoomTo(iso);
    if (iso && window.innerWidth < 900) $("#wc-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ---------------------------------------------------------------- shell
  const seg = (id, cur, opts) => `<div class="gm-seg wc-seg" id="${id}">${opts.map(([v, l]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${cur === v}">${esc(l)}</button>`).join("")}</div>`;
  function skeleton(host) {
    host.innerHTML = `<div id="wc-root" class="wc">
      <div class="wc-top"><div><h3 class="wc-title">🌍 Every country</h3><div class="mut">All 250 countries &amp; territories — hover for the number, click for everything.</div></div>
        <input id="wc-q" class="wc-q" type="search" list="wc-names" placeholder="Find any country… e.g. North Korea" autocomplete="off"><datalist id="wc-names"></datalist></div>
      <div id="wc-stats" class="wc-stats"></div>
      ${seg("wc-metric", W.metric, Object.entries(METRICS).map(([k, m]) => [k, m.label]))}
      <div id="wc-legend" class="wc-legend"></div>
      <div class="wc-grid"><div id="wc-map" class="wc-map"><div class="mut" style="padding:40px">Drawing the world…</div></div><aside id="wc-panel" class="wc-panel"></aside></div>
      ${seg("wc-region", W.region, REGIONS.map((x) => [x, x === "All" ? "All regions" : x]))}
      <div id="wc-table"></div>
      <div class="gm-src" id="wc-sources"></div></div>`;
    const bind = (id, key, after) => $("#" + id, host).addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; W[key] = b.dataset.v; store.set(key, W[key]);
      $("#" + id, host).querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); after(); });
    bind("wc-metric", "metric", paint); bind("wc-region", "region", table);
    const q = $("#wc-q", host);
    q.addEventListener("input", () => { W.q = q.value; table(); const hit = W.data?.countries.find((r) => r.name.toLowerCase() === q.value.trim().toLowerCase()); if (hit) select(hit.iso3, true); });
    q.addEventListener("keydown", (e) => { if (e.key !== "Enter") return; const list = rowsFiltered(); if (list[0]) select(list[0].iso3, true); });
    $("#wc-table", host).addEventListener("click", (e) => { const t = e.target.closest("tr[data-c]"); if (t) { select(t.dataset.c, true); $("#wc-map")?.scrollIntoView({ behavior: "smooth", block: "center" }); } });
    $("#wc-table", host).addEventListener("mousemove", (e) => e.stopPropagation());
  }
  async function render(host, snap) {
    if (snap) joinMarkets(snap);
    if (!window.d3?.geoNaturalEarth1 || !window.topojson) { host.innerHTML = '<div class="mut" style="padding:30px">Loading map engine…</div>'; return setTimeout(() => render(host, snap), 400); }
    if (!$("#wc-root", host)) {
      skeleton(host);
      const gone = () => !$("#wc-root", host);          // someone picked another view while this one was loading
      if (!W.data) await loadData(); if (!W.data || gone()) return;
      try { await loadTopo(); } catch (e) { if (!gone()) $("#wc-map").innerHTML = `<div class="smt-err">Map shapes failed to load: ${esc(e.message)}</div>`; }
      if (gone()) return;
      $("#wc-names").innerHTML = W.data.countries.map((r) => `<option value="${esc(r.name)}">`).join("");
      $("#wc-sources").innerHTML = "Sources: " + (W.data.sources || []).map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join(" · ") +
        ". Values are the latest year each source publishes; the year is shown next to every number.";
      if (W.feats) mountMap(host);
      dossier(W.sel); if (W.sel) zoomTo(W.sel);
      if (!W.bound) {
        W.bound = true; let rt = 0, lastW = window.innerWidth;
        window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (Math.abs(window.innerWidth - lastW) < 40) return; lastW = window.innerWidth;
          if ($("#wc-map") && W.feats) mountMap(document); }, 250); });
        setInterval(loadData, 30 * 60 * 1000);
      }
    } else paint();
  }
  window.WorldCountries = { render, select, _t: { flagIso, METRICS, colorOf, joinMarkets, W, NONE } };
})();
