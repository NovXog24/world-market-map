# SPDX-FileCopyrightText: 2026 Novid Atkinson <https://github.com/NovXog24>
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Keep yfinance from exhausting file handles in a long-running program.

Why this exists: yfinance keeps small SQLite caches with one connection per thread. Batched downloads start many
threads, so the connections pile up. On the author's own system that reached 363 open files against a limit of 256,
and the server could no longer accept a connection.

install() runs once per process and does three things:
  1. replaces the SQLite caches with thread-safe in-memory ones: no file handles, same interface;
  2. closes each download connection after use, so stale sockets cannot collect;
  3. raises this process's own open-file limit (to 8192 at most, never above the system's hard limit).
"""
from __future__ import annotations

import datetime as _dt
import threading

_lock = threading.Lock()
_installed = False


def _install_yfinance_connection_close_policy():
    """Prevent stale Yahoo sockets accumulating in long-lived curl_cffi sessions.

    curl_cffi's default Session keeps reusable connections in each thread's
    Curl handle. Yahoo can close an idle keep-alive socket while that handle is
    retained, leaving it in CLOSE_WAIT. FORBID_REUSE closes each connection
    after its response; the market-data request rate is low enough to prefer
    bounded descriptors over connection reuse.
    """
    try:
        from yfinance.data import YfData
    except Exception:  # noqa: BLE001 — yfinance internals may differ by installed version
        return False
    try:
        from curl_cffi.const import CurlOpt
    except Exception:  # noqa: BLE001 — requests fallback manages its own connection pool
        return True

    def apply(session):
        options = getattr(session, "curl_options", None)
        if isinstance(options, dict):
            options[CurlOpt.FORBID_REUSE] = 1
        return True

    if not getattr(YfData, "_worldmap_connection_close_policy", False):
        original_set_session = YfData._set_session

        def set_session_with_bounded_connections(self, session):
            result = original_set_session(self, session)
            apply(self._session)
            return result

        set_session_with_bounded_connections.__name__ = getattr(
            original_set_session, "__name__", "_set_session")
        set_session_with_bounded_connections.__qualname__ = getattr(
            original_set_session, "__qualname__", "YfData._set_session")
        set_session_with_bounded_connections.__doc__ = getattr(
            original_set_session, "__doc__", None)
        YfData._set_session = set_session_with_bounded_connections
        YfData._worldmap_connection_close_policy = True

    # YfData is a singleton. This applies the policy whether its default
    # session was created before or after the guard was installed.
    instance = YfData()
    return apply(getattr(instance, "_session", None))


class _MemKV:
    """Drop-in for yfinance _TzCache/_ISINCache: lookup(key) -> value | None, store(key, value)."""

    def __init__(self):
        self._d, self._l = {}, threading.Lock()
        self.dummy = False

    def lookup(self, key):
        with self._l:
            return self._d.get(key)

    def store(self, key, value):
        with self._l:
            if value is None:
                self._d.pop(key, None)
            else:
                self._d[key] = value

    @property
    def tz_db(self):
        return None


class _MemCookie:
    """Drop-in for yfinance _CookieCache: lookup(strategy) -> {'cookie', 'age'} | None."""

    def __init__(self):
        self._d, self._l = {}, threading.Lock()
        self.dummy = False

    def lookup(self, strategy):
        with self._l:
            hit = self._d.get(strategy)
        return None if hit is None else {"cookie": hit[0], "age": _dt.datetime.now() - hit[1]}

    def store(self, strategy, cookie):
        with self._l:
            if cookie is None:
                self._d.pop(strategy, None)
            else:
                self._d[strategy] = (cookie, _dt.datetime.now())

    @property
    def Cookie_db(self):  # noqa: N802 (yfinance's name)
        return None


def raise_file_limit(target=8192):
    try:
        import resource
        soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
        want = target if hard == resource.RLIM_INFINITY else min(target, hard)
        if soft != resource.RLIM_INFINITY and soft < want:
            resource.setrlimit(resource.RLIMIT_NOFILE, (want, hard))
        return resource.getrlimit(resource.RLIMIT_NOFILE)[0]
    except Exception:  # noqa: BLE001 — best effort; never block startup
        return None


def install():
    global _installed
    with _lock:
        if _installed:
            return True
        raise_file_limit()
        try:
            from yfinance import cache as c
        except Exception:  # noqa: BLE001 — yfinance missing: nothing to protect
            return False
        if not _install_yfinance_connection_close_policy():
            return False
        for mgr, attr, obj, db in (("_TzCacheManager", "_tz_cache", _MemKV(), "_TzDBManager"),
                                   ("_CookieCacheManager", "_Cookie_cache", _MemCookie(), "_CookieDBManager"),
                                   ("_ISINCacheManager", "_isin_cache", _MemKV(), "_ISINDBManager")):
            m = getattr(c, mgr, None)
            if m is not None:
                setattr(m, attr, obj)
            d = getattr(c, db, None)
            if d is not None and hasattr(d, "close_db"):
                try:
                    d.close_db()
                except Exception:  # noqa: BLE001
                    pass
        _installed = True
        return True
