#!/bin/sh
# World Market Map: first start sets everything up inside this folder, later starts just open it.
# Nothing is installed outside this folder. To remove the program, delete the folder.
cd "$(dirname "$0")" || exit 1
PY=""
for name in python3.13 python3.12 python3.14 python3 python; do
  if command -v "$name" >/dev/null 2>&1 && "$name" -c 'import sys; sys.exit(sys.version_info < (3, 12))' 2>/dev/null; then PY="$name"; break; fi
done
if [ -z "$PY" ]; then
  echo "World Market Map needs Python 3.12 or newer. Get it from https://www.python.org/downloads/ and start this again."
  exit 1
fi
if [ "$1" != "--demo" ] && ! .venv/bin/python -c 'import yfinance' 2>/dev/null; then
  echo "First start: getting the price library. This takes about a minute."
  "$PY" -m venv .venv && .venv/bin/python -m pip install --quiet --disable-pip-version-check --require-hashes --only-binary :all: -r requirements.lock || {
    echo "That did not work, so here is the demo with made-up prices."
    exec "$PY" -m worldmap --demo "$@"
  }
fi
if [ "$1" = "--demo" ]; then exec "$PY" -m worldmap "$@"; fi
exec .venv/bin/python -m worldmap "$@"
