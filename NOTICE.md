# Notice

World Market Map, Copyright (C) 2026 Novid Atkinson (https://github.com/NovXog24), GNU AGPL-3.0 or later.

It comes from Silence, the author's own system built on Odysseus (https://github.com/odysseus-dev/odysseus, AGPL-3.0-or-later, Copyright (C) the Odysseus contributors).

## Included in this repository

| Part | Version | Author | License | Where |
|---|---|---|---|---|
| TradingView Lightweight Charts™ | 5.2.1 | Copyright (c) 2025 TradingView, Inc. https://www.tradingview.com/ | Apache-2.0 | `web/vendor/lightweight-charts.js` |
| d3-array | 3.2.4 | Mike Bostock | ISC | `web/vendor/world/d3-array.min.js` |
| d3-geo | 3.1.1 | Mike Bostock, Charles Karney | ISC, MIT | `web/vendor/world/d3-geo.min.js` |
| topojson-client | 3.1.0 | Mike Bostock | ISC | `web/vendor/world/topojson-client.min.js` |
| world-atlas | 2.0.2 | Mike Bostock; shapes from Natural Earth (public domain) | ISC | `web/vendor/world/countries-50m.json` |
| world-countries | 5.1.0 | Mohammed Le Doze and contributors | ODbL 1.0 | `data/world-countries.json` |
| World Bank Open Data | retrieved 24 December 2026 | The World Bank | CC BY 4.0 | `data/worldbank.json` |

The license texts are in `web/vendor/licenses/`. The World Bank file holds the newest value per country for 15 indicators, stored in a smaller form; the values were not changed.

## Installed on first start, not included

yfinance (Ran Aroussi, Apache-2.0), certifi (MPL-2.0) and the packages they need. The exact versions and checksums are in `requirements.lock`.

## Asked over the internet while it runs

Yahoo Finance, CoinGecko, World Bank and Exchange Rate API. Their data belongs to them and their terms apply.

TradingView, Yahoo, CoinGecko, Finviz and other names belong to their owners. They did not make, check or sponsor this project.
