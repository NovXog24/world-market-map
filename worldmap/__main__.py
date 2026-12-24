# SPDX-FileCopyrightText: 2026 Novid Atkinson <https://github.com/NovXog24>
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Start the map:  python -m worldmap  [--demo] [--port 8877] [--no-browser]"""
import argparse
import sys
import webbrowser

from . import __version__
from .server import serve


def main():
    ask = argparse.ArgumentParser(prog="python -m worldmap", description="The world's markets on one screen, on your own computer.")
    ask.add_argument("--demo", action="store_true", help="made-up prices: works with no internet and nothing installed")
    ask.add_argument("--port", type=int, default=8877, help="local port (default 8877)")
    ask.add_argument("--no-browser", action="store_true", help="do not open the browser")
    ask.add_argument("--version", action="version", version=__version__)
    args = ask.parse_args()
    if not args.demo:
        try:
            import yfinance  # noqa: F401
        except ImportError:
            print("The yfinance package is missing, so there are no live prices yet.\n"
                  "  Install it:   python -m pip install --require-hashes -r requirements.lock\n"
                  "  Or look now:  python -m worldmap --demo")
            return 1

    def ready(url):
        print(f"World Market Map {__version__}{' (DEMO: made-up prices)' if args.demo else ''}\n"
              f"  Open {url}\n  Only this computer can reach it. Press Ctrl+C to stop.", flush=True)
        if not args.no_browser:
            webbrowser.open(url)

    try:
        serve(args.port, args.demo, ready)
    except OSError as error:
        print(f"Port {args.port} is not free ({error.strerror}). Try another one:  python -m worldmap --port {args.port + 1}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
