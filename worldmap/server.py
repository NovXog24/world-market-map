# SPDX-FileCopyrightText: 2026 Novid Atkinson <https://github.com/NovXog24>
# SPDX-License-Identifier: AGPL-3.0-or-later
"""The web server. It answers this computer only, never writes for a browser, and only sends files it loaded at start.

  * It listens on 127.0.0.1 and nowhere else. There is no setting to change that.
  * It checks the Host header, so another website cannot reach it by pointing its own name at your computer.
  * It refuses requests that another website starts (Sec-Fetch-Site).
  * It accepts GET and HEAD only.
  * Page files are read into memory once at start. A web address is never turned into a file path.
  * A strict content security policy lets the page load nothing from anywhere else.
"""
from __future__ import annotations

import gzip
import json
import os
import socket
import socketserver
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import ROOT, __version__, charts, countries, demo, snapshot

HOST = "127.0.0.1"
WEB = ROOT / "web"
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml"}
SECURITY_HEADERS = {
    "Content-Security-Policy": ("default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
                                "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"),
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
}


def load_files():
    """{web address: (type, bytes)} for every page file. Anything not in this table does not exist."""
    table = {}
    for path in sorted(WEB.rglob("*")):
        if path.is_file() and path.suffix in TYPES:
            table["/" + path.relative_to(WEB).as_posix()] = (TYPES[path.suffix], path.read_bytes())
    table["/"] = table["/index.html"]
    return table


class App:
    def __init__(self, demo_mode=False):
        self.demo = demo_mode
        self.files = load_files()
        self.demo_map = demo.build() if demo_mode else None

    def api(self, path, query):
        one = lambda key, default="": (query.get(key) or [default])[0]  # noqa: E731
        if path == "/api/map":
            return {**self.demo_map, "building": False, "age_seconds": 0} if self.demo else snapshot.get()
        if path == "/api/countries":
            return countries.payload(background=not self.demo)
        if path == "/api/chart":
            symbol = charts.prices.normalize(one("symbol")[:24])
            row = next((r for r in (self.demo_map or snapshot.saved())["world"] if r.get("s") == symbol), None)
            if not row:
                raise LookupError("That ticker is not on this map")
            about = {k: row.get(k) for k in ("name", "kind", "country", "currency")}
            return {**about, **(demo if self.demo else charts).view(symbol, one("tf", "1y")[:4])}
        if path == "/api/about":
            return {"version": __version__, "demo": self.demo}
        return None


def make_handler(app, port):
    hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}

    class Handler(BaseHTTPRequestHandler):
        server_version = "world-market-map"
        sys_version = ""
        protocol_version = "HTTP/1.1"
        timeout = 30

        def log_message(self, *args):          # nothing about your visits is written down
            pass

        def send(self, status, kind, body, cache="no-store"):
            packed = "gzip" in (self.headers.get("Accept-Encoding") or "") and len(body) > 1400
            if packed:
                body = gzip.compress(body, 5)
            self.send_response(status)
            for key, value in SECURITY_HEADERS.items():
                self.send_header(key, value)
            self.send_header("Content-Type", kind)
            self.send_header("Cache-Control", cache)
            if packed:
                self.send_header("Content-Encoding", "gzip")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def say(self, status, message):
            self.send(status, TYPES[".json"], json.dumps({"detail": message}).encode())

        def do_GET(self):
            if self.headers.get("Host") not in hosts:
                return self.say(403, "Open this page as http://127.0.0.1 on the computer that runs it")
            if self.headers.get("Sec-Fetch-Site", "none") not in {"none", "same-origin"}:
                # A plain link from another page may open the front page, and nothing else.
                front = self.path == "/" and self.headers.get("Sec-Fetch-Mode") == "navigate" and self.headers.get("Sec-Fetch-Dest") == "document"
                if not front:
                    return self.say(403, "Requests from other websites are refused")
            url = urllib.parse.urlsplit(self.path)
            if url.path in app.files:
                kind, body = app.files[url.path]
                return self.send(200, kind, body, "no-cache")
            if not url.path.startswith("/api/"):
                return self.say(404, "Not found")
            try:
                answer = app.api(url.path, urllib.parse.parse_qs(url.query, max_num_fields=6))
            except ValueError as error:
                return self.say(422, str(error)[:200])
            except LookupError as error:
                return self.say(404, str(error)[:200])
            except Exception:  # noqa: BLE001 - the reason stays on this side; the page gets a plain sentence
                return self.say(503, "The data source did not answer. Nothing was guessed. Try again in a moment.")
            if answer is None:
                return self.say(404, "Not found")
            self.send(200, TYPES[".json"], json.dumps(answer, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode())

        do_HEAD = do_GET

    return Handler


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != "nt"               # on Windows this would let a second program share the port
    request_queue_size = 32

    def server_bind(self):
        if os.name == "nt":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        socketserver.TCPServer.server_bind(self)           # skips the slow name lookup that HTTPServer does here
        self.server_name, self.server_port = self.server_address[:2]

    def handle_error(self, request, client_address):   # a closed browser tab is not an error worth printing
        pass


def serve(port=8877, demo_mode=False, ready=lambda url: None):
    server = Server((HOST, port), BaseHTTPRequestHandler)
    port = server.server_address[1]
    server.RequestHandlerClass = make_handler(App(demo_mode), port)
    ready(f"http://{HOST}:{port}/")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
