// World Market Map. Copyright (C) 2026 Novid Atkinson, https://github.com/NovXog24. SPDX-License-Identifier: AGPL-3.0-or-later
// Optional browser test. Every name the outside services could send is replaced by hostile HTML; none of it may run.
//   python -m worldmap --demo --no-browser      (in one window)
//   npm install playwright && npx playwright install chromium && node tests/hostile_names.js      (in another)
const { chromium } = require("playwright");
const URL = process.argv[2] || "http://127.0.0.1:8877/";
const EVIL = "<img src=x class=pwn onerror=window.PWN=1>\"'`${1}</text></svg><script>window.PWN=1</script>";
const KEYS = new Set(["s", "iso3", "iso2", "ccn3", "region", "sector", "kind", "id", "group", "built_at", "asof", "as_of", "time", "tf", "fetched_at", "us"]);  // used as keys, not shown as text
const poison = (v, k) => Array.isArray(v) ? v.map((x) => poison(x)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([a, x]) => [a, poison(x, a)]))
  : typeof v === "string" && !KEYS.has(k) ? EVIL + v.slice(0, 3) : v;
(async () => {
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  let bad = 0;
  page.on("pageerror", (e) => { bad++; console.log("page error:", e.message.slice(0, 200)); });
  for (const path of ["**/api/map", "**/api/countries", "**/api/chart**"])
    await page.route(path, async (route) => { const answer = await route.fetch(); await route.fulfill({ response: answer, json: poison(await answer.json()) }); });
  const check = async (name) => {
    const found = await page.evaluate(() => document.querySelectorAll(".pwn,img[src=x]").length + (window.PWN || 0) + [...document.scripts].filter((s) => !s.src).length);
    if (found) bad++;
    console.log(found ? "NOT SAFE" : "safe    ", name);
  };
  await page.goto(URL); await page.waitForSelector(".wc-c[data-c=BRA]", { state: "attached" }); await check("countries");
  const land = (await page.evaluateHandle(() => [...document.querySelectorAll(".wc-c")].find((e) => e.dataset.c === "BRA"))).asElement();
  await land.hover({ force: true }); await check("country hover");
  await land.click({ force: true }); await page.waitForTimeout(300); await check("country page");
  for (const view of ["map", "board", "bubble", "matrix"]) {
    await page.click(`#gv-view [data-v=${view}]`); await page.waitForTimeout(400); await check(view);
    const thing = { map: ".gm-tile", board: "#gview-body tbody tr", bubble: "#gview-body circle" }[view];
    if (thing) { await page.locator(thing).first().hover({ force: true }); await check(view + " hover"); }
  }
  await page.click("#gv-view [data-v=board]"); await page.click('#gview-body tr[data-i="1"]'); await page.waitForSelector("#ch-facts div"); await check("chart");
  await browser.close();
  console.log(bad ? "FAILED" : "All safe"); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log("FAILED", e.message.slice(0, 300)); process.exit(1); });
