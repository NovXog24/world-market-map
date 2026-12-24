#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Novid Atkinson <https://github.com/NovXog24>
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Makes the demo that needs nothing: a small website and one single file. Every price in it is made up.

    python tools/make_demo.py            -> dist/demo/ (for a web server) and dist/world-market-map-demo.html

The real program computes everything once, here. The page is the same page, and tools/demo.js answers its questions.
"""
import base64
import hashlib
import html
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from worldmap import charts, countries, demo  # noqa: E402

SHAPES, OUT = 8, ROOT / "dist"
PLACE = "https://novxog24.github.io/market-map/"
TITLE = "World Market Map: try it in your browser"
ABOUT = "The world's markets on one screen: 247 stocks, the largest coins, 250 countries. This demo runs with made-up prices. The real map is free and runs on your own computer."


def packed(thing):
    return json.dumps(thing, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def shape(n, tf):
    """One made-up chart whose last price is 1, so the page can stretch it to any price."""
    d = demo.view(f"SHAPE{n}", tf)
    k = d["facts"]["last"]
    small = lambda v: None if v is None else round(v / k, 5)  # noqa: E731
    d["bars"] = [{**b, **{p: small(b[p]) for p in ("open", "high", "low", "close")}, "volume": round(b["volume"])} for b in d["bars"]]
    d["series"] = {key: [None if v is None else round(v, 1) for v in line] if key == "rsi" else [small(v) for v in line] for key, line in d["series"].items()}
    for key in ("last", "high_52w", "low_52w", "atr14"):
        d["facts"][key] = small(d["facts"][key])
    return d


def data():
    made = {"map": {**demo.build(), "building": False, "age_seconds": 0}, "countries": countries.payload(background=False),
            "shapes": json.loads((ROOT / "web/vendor/world/countries-50m.json").read_text(encoding="utf-8"))}
    made |= {f"chart-{n}-{tf}": shape(n, tf) for n in range(SHAPES) for tf in charts.TIMEFRAMES}
    return {name: packed(thing) for name, thing in made.items()}


def swap(text, old, new):
    if text.count(old) != 1:
        raise SystemExit(f"The page changed, look at this again: {old[:60]!r} is there {text.count(old)} times")
    return text.replace(old, new)


def page():
    text = (ROOT / "web/index.html").read_text(encoding="utf-8")
    text = swap(text, "Country figures are real (World Bank).</p>",
                'Country figures are real (World Bank). <a href="https://github.com/NovXog24/world-market-map#start-it">Get the real map, free</a></p>')
    text = swap(text, "It runs on your computer and only your computer can open it.", "The real one runs on your own computer.")
    text = swap(text, "<body>", '<body data-demo="true">')
    text = swap(text, "<title>World Market Map</title>", f'<title>{TITLE}</title>\n<meta name="description" content="{ABOUT}">\n<meta name="author" content="Novid Atkinson">')
    return swap(text, '<script src="/js/chart.js"></script>', '<script src="/js/demo.js"></script>\n<script src="/js/chart.js"></script>')


def licenses():
    """The bundled parts keep their licenses, also when everything is in one file."""
    own = "World Market Map: Copyright (C) 2026 Novid Atkinson, GNU AGPL-3.0 or later.\nThe complete source code: https://github.com/NovXog24/world-market-map\n"
    parts = [f"{'=' * 20} {p.stem}\n{p.read_text(encoding='utf-8')}" for p in sorted((ROOT / "web/vendor/licenses").glob("*.txt"))]
    return "<details><summary>Licenses of the parts inside</summary><pre style=\"white-space:pre-wrap\">" + html.escape("\n".join([own, *parts])) + "</pre></details>\n</footer>"


def main():
    files, text = data(), page()
    script = (ROOT / "tools/demo.js").read_text(encoding="utf-8").replace("% SHAPES", f"% {SHAPES}")
    # ---- a small website
    site = OUT / "demo"
    shutil.rmtree(site, ignore_errors=True)
    shutil.copytree(ROOT / "web", site, ignore=shutil.ignore_patterns("index.html", "countries-50m.json"))
    (site / "data").mkdir()
    for name, body in files.items():
        (site / "data" / f"{name}.json").write_text(body, encoding="utf-8", newline="\n")
    (site / "js/demo.js").write_text(script, encoding="utf-8", newline="\n")
    head = ("<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'\">\n"
            f'<link rel="canonical" href="{PLACE}">\n<meta property="og:title" content="{TITLE}">\n<meta property="og:description" content="{ABOUT}">\n'
            f'<meta property="og:url" content="{PLACE}">\n<meta property="og:image" content="{PLACE}share.jpg">\n<meta name="twitter:card" content="summary_large_image">\n')
    links = ", ".join(f'<a href="vendor/licenses/{p.name}">{p.stem}</a>' for p in sorted((ROOT / "web/vendor/licenses").glob("*.txt")))
    web = swap(swap(re.sub(r'(href|src)="/', r'\1="', text), "</head>", head + "</head>"), "</footer>", f"<p>Licenses of the parts inside: {links}</p>\n</footer>")
    (site / "index.html").write_text(web, encoding="utf-8", newline="\n")
    # ---- the same thing as one file
    css = lambda m: "<style>" + (ROOT / "web" / m[1]).read_text(encoding="utf-8") + "</style>"  # noqa: E731
    code = lambda m: "<script>" + re.sub(r"</(script)", r"<\\/\1", script if m[1] == "js/demo.js" else (ROOT / "web" / m[1]).read_text(encoding="utf-8"), flags=re.I) + "</script>"  # noqa: E731
    one = re.sub(r'<link rel="stylesheet" href="/([^"]+)">', css, swap(text, "</footer>", licenses()))
    icon = base64.b64encode((ROOT / "web/icon.svg").read_bytes()).decode()
    one = swap(one, 'href="/icon.svg"', f'href="data:image/svg+xml;base64,{icon}"')
    inside = "".join(f'<script type="application/json" id="data-{name}">' + body.replace("<", "\\u003c") + "</script>\n" for name, body in files.items())
    one = re.sub(r'<script src="/([^"]+)"></script>', code, one)
    one = swap(one, '<main id="main"></main>', '<main id="main"></main>\n' + inside)
    marks = sorted({"'sha256-" + base64.b64encode(hashlib.sha256(s.encode()).digest()).decode() + "'" for s in re.findall(r"<script>(.*?)</script>", one, re.S)})
    one = swap(one, "</head>", f"<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src {' '.join(marks)}; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'\">\n</head>")
    # the policy counts from where it stands, so it goes first
    policy = re.search(r'<meta http-equiv="Content-Security-Policy"[^>]*>\n', one)[0]
    one = one.replace(policy, "", 1).replace('<meta charset="utf-8">\n', '<meta charset="utf-8">\n' + policy, 1)
    (OUT / "world-market-map-demo.html").write_text(one, encoding="utf-8", newline="\n")
    print(f"dist/demo: {sum(f.stat().st_size for f in site.rglob('*') if f.is_file()) / 1e6:.1f} MB, one file: {(OUT / 'world-market-map-demo.html').stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
