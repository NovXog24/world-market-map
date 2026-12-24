#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Novid Atkinson <https://github.com/NovXog24>
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Packs what people download. The names never change, so a link to the latest version never breaks.

    python tools/pack.py            -> dist/world-market-map.zip, dist/world-market-map-demo.html, dist/SHA256SUMS.txt

Only files that git knows go in. The same input gives the same ZIP, byte for byte. (Python 3.14 on Windows compresses
the same files a little differently, so a ZIP made there has another checksum.)
"""
import hashlib
import re
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT, NAME = Path(__file__).resolve().parents[1], "world-market-map"
LEFT_OUT = re.compile(r"\.git|media/|tests/|tools/")


def main():
    subprocess.run([sys.executable, "-B", str(ROOT / "tools/make_demo.py")], check=True)
    files = subprocess.run(["git", "ls-files"], cwd=ROOT, check=True, capture_output=True, text=True).stdout.splitlines()
    files = sorted(f for f in files if not LEFT_OUT.match(f))
    out = ROOT / "dist" / f"{NAME}.zip"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as pack:
        for name in files:
            info = zipfile.ZipInfo(f"{NAME}/{name}", (2026, 1, 1, 0, 0, 0))
            info.create_system = 3                                        # Mac and Linux keep "may be started"
            info.compress_type, info.external_attr = zipfile.ZIP_DEFLATED, (0o100755 if name.endswith((".sh", ".command")) else 0o100644) << 16
            body = (ROOT / name).read_bytes()
            if name.endswith(".md"):                                      # pictures are not in the ZIP, so point to the web
                body = body.replace(b"](media/", f"](https://raw.githubusercontent.com/NovXog24/{NAME}/main/media/".encode())
            if name.endswith(".bat"):                                     # Windows wants its own line ends
                body = body.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
            pack.writestr(info, body)
    lines = [f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}\n" for p in (out, ROOT / "dist" / f"{NAME}-demo.html")]
    (ROOT / "dist/SHA256SUMS.txt").write_text("".join(lines), encoding="ascii", newline="\n")
    print("".join(lines), end="")


if __name__ == "__main__":
    main()
