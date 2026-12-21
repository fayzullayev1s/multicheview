"""Lichess master opening explorer client and position cache."""
import hashlib
import json
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

import chess

ENDPOINT = "https://explorer.lichess.ovh/masters"

_lock = threading.Lock()
_last_req = 0.0
_enabled = True
_token = None
_cache_dir = None
_mem_cache = {}
blocked_until = 0.0
last_error = None
patient = False          # long jobs (recalculate) wait out a 429 instead of giving up
MIN_GAP = 1.2            # seconds between requests: Lichess rate-limits the explorer hard


def _epd(fen):
    try:
        return chess.Board(fen).epd()
    except Exception:
        parts = fen.split()
        return " ".join(parts[:4]) if len(parts) >= 4 else fen


def _cache_path(epd):
    if not _cache_dir:
        return None
    h = hashlib.sha1(epd.encode("utf-8")).hexdigest()
    return os.path.join(_cache_dir, f"{h}.json")


def _cache_read(epd):
    if epd in _mem_cache:
        entry = _mem_cache[epd]
        n, t = entry.get("n"), entry.get("t", 0)
        if n is not None:
            if n > 0 or (n == 0 and time.time() - t <= 30 * 86400):
                return n
            _mem_cache.pop(epd, None)

    p = _cache_path(epd)
    if p and os.path.exists(p):
        try:
            with open(p, "r", encoding="utf-8") as f:
                entry = json.load(f)
            n, t = entry.get("n"), entry.get("t", 0)
            if n is not None:
                if n > 0 or (n == 0 and time.time() - t <= 30 * 86400):
                    _mem_cache[epd] = entry
                    return n
        except Exception:
            pass
    return None


def _cache_write(epd, n):
    now = int(time.time())
    entry = {"n": n, "t": now}
    _mem_cache[epd] = entry
    p = _cache_path(epd)
    if p:
        try:
            os.makedirs(os.path.dirname(p), exist_ok=True)
            tmp = p + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(entry, f)
            os.replace(tmp, p)
        except OSError:
            pass


def _fetch(fen):
    global blocked_until, last_error
    if blocked_until and time.time() < blocked_until:
        return None
    url = f"{ENDPOINT}?fen={urllib.parse.quote(fen)}&moves=0&topGames=0&recentGames=0"
    token = _token or os.environ.get("LICHESS_TOKEN")
    headers = {"User-Agent": "MultiCheview/0.1"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=6) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            last_error = None
            return data
    except urllib.error.HTTPError as e:
        last_error = f"HTTP {e.code}"
        if e.code == 429:
            try:
                wait = int(e.headers.get("Retry-After", 0))
            except (TypeError, ValueError):
                wait = 0
            blocked_until = time.time() + max(wait, 65)         # Lichess asks for about a minute
        elif e.code in (401, 403):
            blocked_until = time.time() + 600
        return None
    except Exception as e:
        last_error = str(e)
        return None


def games(fen):
    global _last_req
    if not fen:
        return None

    epd = _epd(fen)
    cached = _cache_read(epd)
    if cached is not None:
        return cached

    if not _enabled or (blocked_until and time.time() < blocked_until and not (patient and last_error == "HTTP 429")):
        return None

    with _lock:
        cached = _cache_read(epd)
        if cached is not None:
            return cached

        if patient and last_error == "HTTP 429" and blocked_until > time.time():
            time.sleep(blocked_until - time.time() + 1)         # rate limit: wait it out, then carry on
        if not _enabled or (blocked_until and time.time() < blocked_until):
            return None

        now = time.time()
        elapsed = now - _last_req
        if elapsed < MIN_GAP:
            time.sleep(MIN_GAP - elapsed)
        _last_req = time.time()

        res = _fetch(fen)
        if res is None:
            return None

        if isinstance(res, dict):
            total = int(res.get("white", 0) + res.get("draws", 0) + res.get("black", 0))
        elif isinstance(res, int):
            total = res
        else:
            return None

        _cache_write(epd, total)
        return total


def is_book(board, threshold=10):
    g = games(board.fen())
    if g is None:
        return None
    return g >= threshold


def set_patient(on):
    global patient
    patient = bool(on)


def configure(token=None, cache_dir=None, enabled=None):
    global _token, _cache_dir, _enabled
    if token is not None:
        _token = token
    if cache_dir is not None:
        if cache_dir != _cache_dir:
            _mem_cache.clear()
        _cache_dir = cache_dir
    if enabled is not None:
        _enabled = bool(enabled)


def _cached_count():
    if _cache_dir and os.path.isdir(_cache_dir):
        try:
            return sum(1 for f in os.listdir(_cache_dir) if f.endswith(".json") and not f.endswith(".tmp"))
        except OSError:
            pass
    return len(_mem_cache)


def status():
    is_blocked = bool(blocked_until and time.time() < blocked_until)
    return {
        "enabled": bool(_enabled),
        "blocked": is_blocked,
        "error": last_error,
        "cached": _cached_count(),
    }
