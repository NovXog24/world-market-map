# World Market Map

**The world's markets on one screen, running on your own computer.**
247 stocks, 60 of the largest crypto coins, 49 stock markets, 45 currencies, commodities, interest rates and all 250 countries and territories. No account, no key, no tracking.

Made by **[Novid Atkinson](https://github.com/NovXog24)** · Austin, Texas · founder of [Uncommon Eco](https://uncommoneco.com)

![A mouse moves over a wall of green and red company tiles. Each tile lifts and shows the company's value, price and changes](media/hover.webp)

*Real screens, filmed in Silence, my own assistant system, where this map comes from. Prices of 23 December 2026.*

## Get it

| You want | Take this | It needs |
|---|---|---|
| **To look at it now** | **[Open the demo in your browser](https://novxog24.github.io/market-map/)** (made-up prices) | nothing |
| **The real map** | **[Download world-market-map.zip](https://github.com/NovXog24/world-market-map/releases/latest/download/world-market-map.zip)** (0.6 MB) | Python |
| **The demo in one file,** for offline or to show someone | [Download world-market-map-demo.html](https://github.com/NovXog24/world-market-map/releases/latest/download/world-market-map-demo.html) (3.7 MB) | a browser |
| **The code** | `git clone https://github.com/NovXog24/world-market-map` | Git, Python |

GitHub builds these files from this code after all tests pass, with [checksums](https://github.com/NovXog24/world-market-map/releases/latest/download/SHA256SUMS.txt) and a signed proof of where they come from.

## Start it

You need [Python 3.12 or newer](https://www.python.org/downloads/). [Download the ZIP](https://github.com/NovXog24/world-market-map/releases/latest/download/world-market-map.zip) and unpack it. Then:

| Your computer | What to do |
|---|---|
| **Windows** | Double-click `start.bat`. If Windows warns about an unknown program, choose *More info*, then *Run anyway* |
| **Mac** | Open Terminal, type `sh` and a space, drag `start.sh` into the window, press Enter |
| **Linux** | Run `./start.sh` |

Your browser opens by itself. The first map takes about a minute (63 seconds in my test). After that the last map shows at once and refreshes in the background every hour.

Only want to look? This works with no internet and nothing installed, with made-up prices:

```
python -m worldmap --demo
```

Everything stays inside this one folder. To remove the program, delete the folder.

## What you can do

| | |
|---|---|
| ![World map colored by economic growth, with Brazil open at the side](media/world.webp) **Every country.** Growth, inflation, debt, jobs, stock market, currency and sanctions for all 250. Hover for the number, click for the full page. | ![Companies as tiles sized by value and colored by change](media/map.webp) **Market map.** Tile size is the company's value in dollars, color is the change. Group by sector, region or country, from one day to one year. |
| ![Table of the world's stock markets with six time ranges and small lines](media/board.webp) **World board.** Every market, currency, commodity, coin and stock in one table you can sort. | ![Bubbles placed by one-month and one-year change](media/bubble.webp) **Bubble.** Who leads, who lags, who is turning. |
| ![Grid of markets by region and time range](media/matrix.webp) **Matrix.** One region at a time, every time range at once. | ![Candle chart of ASML with averages, volume, RSI and MACD](media/chart.webp) **Charts.** Click anything. Candles, averages, bands, volume, RSI, MACD, and plain facts such as how far the price is from its high. |

It works with a keyboard and on a phone-sized window too.

## What leaves your computer

| Service | What it is asked | How often |
|---|---|---|
| Yahoo Finance, through [yfinance](https://github.com/ranaroussi/yfinance) | prices and share counts for the tickers on the map | every hour while the page is open; share counts once a day |
| [CoinGecko](https://www.coingecko.com) | the list of the largest coins | with every refresh |
| [World Bank](https://data.worldbank.org) | country figures | once a day |
| [Exchange Rate API](https://www.exchangerate-api.com) | currency rates | every 6 hours |

That is the whole list. They see your internet address, as any website does. Nothing about you, your money or your clicks is collected, saved or sent.

## How it works

```mermaid
flowchart LR
  Y["Yahoo Finance"] --> B
  C["CoinGecko"] --> B
  W["World Bank"] --> B
  E["Exchange Rate API"] --> B
  B["snapshot.py and countries.py<br/>check, convert to dollars,<br/>keep the last good copy"] --> S["server.py<br/>answers this computer only"]
  S --> P["Your browser<br/>map, board, bubble, matrix, charts"]
```

| File | Job |
|---|---|
| [`catalog.py`](worldmap/catalog.py) | the lists. Add or remove a company here, one line each |
| [`prices.py`](worldmap/prices.py), [`crypto.py`](worldmap/crypto.py), [`countries.py`](worldmap/countries.py) | one file per kind of source |
| [`snapshot.py`](worldmap/snapshot.py) | joins everything into the one picture all views share |
| [`charts.py`](worldmap/charts.py), [`indicators.py`](worldmap/indicators.py) | averages, RSI, MACD, bands and the facts under a chart |
| [`server.py`](worldmap/server.py) | the small local web server |
| [`web/js`](web/js) | the page: plain JavaScript, no framework, no build step |

### Details that keep it honest

- **Missing means missing.** If a price does not arrive, the map says so. It never fills in a guess.
- **A bad refresh cannot replace a good map.** If fewer than 80% of the companies come back, the old map stays.
- **Pence are not pounds.** London prices come in pence. Without that step AstraZeneca would look 100 times too big.
- **Same letters, different coin.** Two coins can share a ticker. A price history is used only when it matches the coin's real price.
- **No invented sizes.** Commodities have no company value, so their tiles are all equal.
- **No buy or sell signals.** It shows what happened. It does not tell you what to do.

## Safe to run

The program listens on `127.0.0.1` only, so other devices cannot reach it. It refuses requests from other websites, cannot be written to, and loads nothing from outside into the page. Every package is fixed to an exact version and checksum. Details and how to report a problem: [SECURITY.md](SECURITY.md).

## Limits

- Yahoo Finance has no official open interface. Prices are delayed, can be wrong, and the link can break when Yahoo changes something. Read [Yahoo's terms](https://legal.yahoo.com/us/en/yahoo/terms/otos/index.html) before you use the data for more than your own learning.
- A few stock markets have no usable data on some days. They are listed as unavailable.
- Sanctions and "no stock exchange" notes were checked by hand in October 2026. Check the official source before you rely on them.
- This is not advice to buy or sell anything.

## Tests

```
python -m unittest
```

They need no internet and no extra packages. GitHub runs them on Windows, Mac and Linux for every change, together with a real start from `start.bat` and `start.sh`.

## Where it comes from

This is one part of **Silence**, the assistant system I run on my own computers. Silence is built on [Odysseus](https://github.com/odysseus-dev/odysseus), an open-source project. The market map is one of the parts I added, and here it runs alone. I design the screens and the rules, direct AI coding agents to build them, and check the result.

More of my work: [github.com/NovXog24](https://github.com/NovXog24) · [uncommoneco.com](https://uncommoneco.com) · [LinkedIn](https://www.linkedin.com/in/novid-atkinson-668546276/)

## Thank you

This map stands on other people's work:

- **[Odysseus](https://github.com/odysseus-dev/odysseus)** and its contributors, the base of Silence (AGPL-3.0)
- **[yfinance](https://github.com/ranaroussi/yfinance)** by Ran Aroussi (Apache-2.0)
- **[Lightweight Charts](https://github.com/tradingview/lightweight-charts)** by TradingView (Apache-2.0)
- **[D3](https://github.com/d3/d3)** and **[TopoJSON](https://github.com/topojson/topojson)** by Mike Bostock (ISC)
- **[Natural Earth](https://www.naturalearthdata.com)** map shapes, by volunteers (public domain)
- **[World Countries](https://github.com/mledoze/countries)** by Mohammed Le Doze (ODbL)
- **[World Bank Open Data](https://data.worldbank.org)** (CC BY 4.0), **[CoinGecko](https://www.coingecko.com)** and **[Exchange Rate API](https://www.exchangerate-api.com)**
- **[Finviz](https://finviz.com/map.ashx)**, whose map made this way of looking at markets popular. None of its code or data is used here

None of these companies or people made, checked or sponsor this project.

## License

Copyright (C) 2026 Novid Atkinson. [GNU AGPL-3.0 or later](LICENSE): use it, change it and share it. If you share it or run a changed version for others, share your code too and keep the credit. Bundled parts keep their own licenses, listed in [NOTICE.md](NOTICE.md).
