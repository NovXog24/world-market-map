# SPDX-FileCopyrightText: 2026 Novid Atkinson <https://github.com/NovXog24>
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Starts the program with start.bat or start.sh from a clean folder and asks it for its version. Needs internet."""
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT, PORT = Path(__file__).resolve().parents[1], "8899"
command = ["cmd", "/c", str(ROOT / "start.bat")] if os.name == "nt" else ["sh", str(ROOT / "start.sh")]
program = subprocess.Popen([*command, "--no-browser", "--port", PORT], stdin=subprocess.DEVNULL)
try:
    end = time.time() + 240
    while time.time() < end:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/api/about", timeout=3) as answer:
                about = json.load(answer)
            print(about)
            sys.exit(0 if about == {"version": about["version"], "demo": False} else "It fell back to the demo")
        except OSError:
            if program.poll() is not None:
                sys.exit(f"The start file stopped early with code {program.returncode}")
            time.sleep(1)
    sys.exit("It did not answer in time")
finally:
    if os.name == "nt":
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(program.pid)], capture_output=True)
    else:
        program.terminate()
