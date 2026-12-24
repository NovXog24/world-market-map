# SPDX-FileCopyrightText: 2026 Novid Atkinson <https://github.com/NovXog24>
# SPDX-License-Identifier: AGPL-3.0-or-later
"""World Market Map: the world's stocks, crypto, currencies and countries on one screen, on your own computer."""
from pathlib import Path

__version__ = "1.0.0"
ROOT = Path(__file__).resolve().parents[1]
CACHE_DIR = ROOT / ".cache"          # everything this program saves goes here, inside its own folder
USER_AGENT = f"world-market-map/{__version__}"
SOURCE = "Yahoo Finance via yfinance (unofficial, delayed)"
