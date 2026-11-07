"""chess.com public-API client plus the local store (settings, cached monthly archives, finished reviews).

Past months are fetched once and kept; the current month is re-fetched when older than CURRENT_TTL.
Nothing is analysed here: a game is only reviewed when the user presses Review on it.
"""
import io
import json
import math
import os
import re
import threading
import time
import urllib.error
import urllib.request

import chess
import chess.pgn

import openings

UA = "ChessTrainer/0.3 (local analysis app)"
USER_RE = re.compile(r"^[A-Za-z0-9_-]{3,25}$")
CURRENT_TTL = 120          # seconds before the current month is fetched again


class NotFound(Exception):
    pass


def http_json(url, timeout=15):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        if e.code in (404, 410):
            raise NotFound(url) from e
        raise


def profile(username):
    if not USER_RE.match(username or ""):
        raise ValueError("That doesn't look like a chess.com username.")
    try:
        p = http_json(f"https://api.chess.com/pub/player/{username.lower()}")
    except NotFound:
        raise NotFound(f"No chess.com player called “{username}”.")
    return {"username": p.get("username", username), "name": p.get("name"), "avatar": p.get("avatar"),
            "url": p.get("url"), "country": (p.get("country") or "").rsplit("/", 1)[-1] or None}


# ------------------------------------------------------------------ accuracy
# chess.com's accuracy formula is not public. This model keeps the Lichess shape (win chance from the evaluation, a
# per-move score that falls with the win chance lost) but its three constants were fitted to the accuracies chess.com
# itself published for 144 of your games (mean error 3.9 points, 4.3 / 3.8 on held-out halves; the plain Lichess
# constants were 7.3 off). The game score is the harmonic mean of the move scores, which punishes single bad moves.
ACC_K, ACC_A, ACC_B = 0.0019, 82.0, -0.13
ACC_MODEL = 2           # bump when the constants change: stored accuracies are recomputed on the next start


def _win(cp):
    cp = max(-1000, min(1000, cp))
    return 50 + 50 * (2 / (1 + math.exp(-ACC_K * cp)) - 1)


def _move_acc(before, after):
    drop = before - after
    if drop <= 0:
        return 100.0
    return max(0.0, min(100.0, ACC_A * math.exp(ACC_B * drop) + (99 - ACC_A) + 1))


def accuracies(review):
    """(white, black) game accuracy."""
    wp = [_win(p["ev"]) for p in review["plies"]] + [_win(review["finalEv"])]
    if len(wp) < 2:
        return None, None
    out = {}
    for color in (True, False):
        acc = []
        for i, p in enumerate(review["plies"]):
            if p["w"] != color:
                continue
            acc.append(_move_acc(wp[i], wp[i + 1]) if color else _move_acc(100 - wp[i], 100 - wp[i + 1]))
        out[color] = round(len(acc) / sum(1 / max(a, 1e-6) for a in acc), 1) if acc else None
    return out[True], out[False]


# ------------------------------------------------------------------ store

class Store:
    def __init__(self, root, offline=False):
        self.root = root
        self.offline = offline        # never touch the network (tests, or no internet)
        self.arch = os.path.join(root, "archives")
        self.rev = os.path.join(root, "reviews")
        for d in (self.arch, self.rev):
            os.makedirs(d, exist_ok=True)
        self.lock = threading.Lock()
        self._summary_cache = {}

    def _read(self, path, default):
        try:
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return default

    def _write(self, path, obj):
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(obj, f)
        os.replace(tmp, path)

    # settings
    def config(self):
        cfg = self._read(os.path.join(self.root, "config.json"), {})
        if "explorer" not in cfg:
            cfg["explorer"] = True
        if "accounts" not in cfg:
            u = cfg.get("username")
            if u:
                prof = cfg.get("profile") or {}
                av = prof.get("avatar") if isinstance(prof, dict) else None
                cfg["accounts"] = [{"username": u, "avatar": av}]
            else:
                cfg["accounts"] = []
        else:
            seen = set()
            clean = []
            for a in cfg.get("accounts") or []:
                if isinstance(a, dict) and a.get("username"):
                    k = a["username"].lower()
                    if k not in seen:
                        seen.add(k)
                        clean.append({"username": a["username"], "avatar": a.get("avatar")})
            cfg["accounts"] = clean
        return cfg

    def save_config(self, cfg):
        with self.lock:
            if "accounts" in cfg:
                seen = set()
                clean = []
                for a in cfg.get("accounts") or []:
                    if isinstance(a, dict) and a.get("username"):
                        k = a["username"].lower()
                        if k not in seen:
                            seen.add(k)
                            clean.append({"username": a["username"], "avatar": a.get("avatar")})
                cfg["accounts"] = clean
            self._write(os.path.join(self.root, "config.json"), cfg)

    # reviews
    def _rpath(self, gid):
        if not re.match(r"^[A-Za-z0-9_-]{1,40}$", gid or ""):
            raise ValueError("bad game id")
        return os.path.join(self.rev, gid + ".json")

    def index(self):
        return self._read(os.path.join(self.rev, "index.json"), {})

    def has_review(self, gid):
        return os.path.exists(self._rpath(gid))

    def load_review(self, gid):
        return self._read(self._rpath(gid), None)

    def save_review(self, gid, review, meta=None):
        acc_w, acc_b = accuracies(review)
        with self.lock:
            self._write(self._rpath(gid), review)
            idx = self.index()
            idx[gid] = dict(meta or {}, accW=acc_w, accB=acc_b, reviewedAt=int(time.time()))
            self._write(os.path.join(self.rev, "index.json"), idx)

    def refresh_accuracies(self):
        """Recompute the stored accuracies after the accuracy model changed (cheap: a few dozen small files)."""
        marker = os.path.join(self.rev, "acc_model.json")
        if self._read(marker, {}).get("v") == ACC_MODEL:
            return 0
        n = 0
        with self.lock:
            idx = self.index()
            for gid, meta in idx.items():
                r = self._read(self._rpath(gid), None)
                if r and r.get("plies"):
                    meta["accW"], meta["accB"] = accuracies(r)
                    n += 1
            self._write(os.path.join(self.rev, "index.json"), idx)
            self._write(marker, {"v": ACC_MODEL})
        return n

    # archives: fetched month by month, newest first, only as far back as a pull needs
    def _udir(self, username):
        d = os.path.join(self.arch, username.lower())
        os.makedirs(d, exist_ok=True)
        return d

    def months(self, username):
        """Month archive URLs (oldest first). Cached; re-fetched at most every CURRENT_TTL seconds."""
        udir = self._udir(username)
        path = os.path.join(udir, "_months.json")
        cached = self._read(path, None)
        if not self.offline and (cached is None or time.time() - os.path.getmtime(path) > CURRENT_TTL):
            try:
                cached = http_json(f"https://api.chess.com/pub/player/{username.lower()}/games/archives")["archives"]
                self._write(path, cached)
            except NotFound:
                raise NotFound(f"No chess.com player called “{username}”.")
            except Exception:
                if cached is None:
                    raise
        if cached is None:                          # offline without an index: use the month files we have
            cached = ["/" + f[:-5].replace("-", "/") for f in sorted(os.listdir(udir)) if re.match(r"^\d{4}-\d{2}\.json$", f)]
        return cached

    def total_games(self, username):
        """How many games the player has on chess.com, from their public stats (wins + losses + draws of every rated
        kind). Unrated games are not in it, so it is a close count, not an exact one. Cached for an hour; None if unknown."""
        path = os.path.join(self._udir(username), "_stats.json")
        cached = self._read(path, None)
        if not self.offline and (cached is None or time.time() - os.path.getmtime(path) > 3600):
            try:
                cached = http_json(f"https://api.chess.com/pub/player/{username.lower()}/stats")
                self._write(path, cached)
            except Exception:                       # unreachable: remember that for the hour too, so history doesn't wait on it every time
                if cached is None:
                    cached = {}
                    self._write(path, cached)
        if not isinstance(cached, dict):
            return None
        n = sum(sum(int(v.get("record", {}).get(k, 0) or 0) for k in ("win", "loss", "draw"))
                for key, v in cached.items() if key.startswith("chess") and isinstance(v, dict))
        return n or None

    def month_games(self, username, url):
        ym = "-".join(url.rstrip("/").split("/")[-2:])
        path = os.path.join(self._udir(username), ym + ".json")
        current = url.endswith(time.strftime("%Y/%m", time.gmtime()))
        fresh = os.path.exists(path) and not (current and time.time() - os.path.getmtime(path) > CURRENT_TTL)
        if fresh or self.offline:
            return ym, self._read(path, {"games": []}).get("games", [])
        try:
            data = http_json(url)
            self._write(path, data)
        except Exception:
            data = self._read(path, {"games": []})
        return ym, data.get("games", [])

    # pulled games: the user chooses how many recent games to bring in; later pulls skip those already here
    def pulled(self, username):
        return self._read(os.path.join(self._udir(username), "_pulled.json"), [])

    def pull(self, username, count, skip_ids=(), only_newer=False):
        """Bring in the newest games not pulled yet. only_newer: ignore games older than the newest one we already have
        (used when opening the history, so it picks up what was played since without reaching back in time)."""
        count = max(1, min(1000, int(count)))           # Game History asks for up to a few pages at once when you jump ahead
        have = self.pulled(username)
        taken = {p["id"] for p in have} | set(skip_ids)
        cut = max((p.get("end") or 0 for p in have), default=0) if only_newer else 0
        added = []
        months = self.months(username)
        cut_ym = time.strftime("%Y-%m", time.gmtime(cut)) if cut else ""
        for url in reversed(months):                # newest month first; stop as soon as we have enough
            if only_newer and cut_ym and "-".join(url.rstrip("/").split("/")[-2:]) < cut_ym:
                break                               # nothing older than what we hold can be "new": don't walk the whole archive
            ym, games = self.month_games(username, url)
            for g in sorted(games, key=lambda g: g.get("end_time") or 0, reverse=True):
                gid = game_id(g)
                if gid and gid not in taken and g.get("pgn") and (g.get("end_time") or 0) > cut:
                    added.append({"id": gid, "month": ym, "end": g.get("end_time")})
                    taken.add(gid)
                    if len(added) >= count:
                        break
            if len(added) >= count:
                break
        with self.lock:
            self._write(os.path.join(self._udir(username), "_pulled.json"), have + added)
        return added

    # Every pulled game is also kept on its own (a few KB), so the big month downloads are only a cache that can be
    # thrown away after a week and fetched again when "More games" needs older ones.
    def _gdir(self, username):
        d = os.path.join(self._udir(username), "_games")
        os.makedirs(d, exist_ok=True)
        return d

    def pulled_games(self, username):
        gdir = self._gdir(username)
        out, missing = [], {}
        for p in self.pulled(username):
            g = self._read(os.path.join(gdir, p["id"] + ".json"), None)
            if g:
                out.append(g)
            else:
                missing.setdefault(p["month"], set()).add(p["id"])
        for ym, ids in missing.items():              # first run after the upgrade: copy them out of the month files
            data = self._read(os.path.join(self._udir(username), ym + ".json"), {"games": []})
            for g in data.get("games", []):
                gid = game_id(g)
                if gid in ids:
                    self._write(os.path.join(gdir, gid + ".json"), g)
                    out.append(g)
        return out

    def find_game(self, username, gid):
        for g in self.pulled_games(username):
            if game_id(g) == gid:
                return g
        raise NotFound("game not found among your pulled games")

    def clean_cache(self, max_age_days=7):
        """Delete downloaded month files older than max_age_days (their pulled games are kept separately). Returns bytes freed."""
        freed, cutoff = 0, time.time() - max_age_days * 86400
        for user in os.listdir(self.arch):
            udir = os.path.join(self.arch, user)
            if not os.path.isdir(udir):
                continue
            self.pulled_games(user)                  # makes sure every pulled game has its own copy first
            for f in os.listdir(udir):
                p = os.path.join(udir, f)
                if re.fullmatch(r"\d{4}-\d{2}\.json", f) and os.path.getmtime(p) < cutoff:
                    freed += os.path.getsize(p)
                    os.remove(p)
        return freed

    def storage(self):
        """Bytes used by the saved reviews, the per-game copies, the download cache and everything else under data/."""
        def size(path):
            tot = 0
            for root, _, files in os.walk(path):
                for f in files:
                    try:
                        tot += os.path.getsize(os.path.join(root, f))
                    except OSError:
                        pass
            return tot
        cache = games = 0
        for user in os.listdir(self.arch) if os.path.isdir(self.arch) else []:
            udir = os.path.join(self.arch, user)
            if os.path.isdir(udir):
                games += size(os.path.join(udir, "_games"))
                cache += size(udir) - size(os.path.join(udir, "_games"))
        total = size(self.root)
        reviews = size(self.rev)
        return {"total": total, "reviews": reviews, "reviewCount": len([f for f in os.listdir(self.rev) if f.endswith(".json") and f not in ("index.json", "acc_model.json")]) if os.path.isdir(self.rev) else 0,
                "games": games, "cache": cache, "other": max(0, total - reviews - games - cache)}


# ------------------------------------------------------------------ summaries for the game list

def game_id(g):
    return g.get("url", "").rstrip("/").rsplit("/", 1)[-1] or g.get("uuid", "")


def _opening(eco_url):
    """chess.com opening URL -> (name, number of book plies when the URL names the last book move)."""
    if not eco_url:
        return None, 0
    slug = eco_url.rstrip("/").rsplit("/", 1)[-1]
    book = 0
    m = re.search(r"-(\d+)\.(\.\.)?([A-Za-z0-9+#=]+)$", slug)
    if m:
        book = 2 * (int(m.group(1)) - 1) + (2 if m.group(2) else 1)
        slug = slug[:m.start()]
    name = slug.replace("-", " ").replace("Queens", "Queen's").replace("Kings", "King's").strip()
    name = re.split(r"\s\d+\.", name)[0].strip()          # drop move numbers left inside the slug
    return name, book


RESULT_WORDS = {"checkmated": "checkmate", "timeout": "time", "resigned": "resignation", "abandoned": "abandonment",
                "stalemate": "stalemate", "repetition": "repetition", "agreed": "agreement", "insufficient": "insufficient material",
                "timevsinsufficient": "timeout vs insufficient material", "50move": "50-move rule"}


def summarize(g, username, idx):
    pgn = g.get("pgn", "")
    head = dict(re.findall(r'\[(\w+) "([^"]*)"\]', pgn))
    key = (game_id(g), len(pgn))
    plies = None
    ucis = []
    try:
        game = chess.pgn.read_game(io.StringIO(pgn))
        if game:
            ucis = [m.uci() for m in game.mainline_moves()]
            plies = len(ucis)
        else:
            plies = 0
    except Exception:
        plies = 0
    w, b = g.get("white", {}), g.get("black", {})
    me_white = (w.get("username", "").lower() == username.lower())
    mine, theirs = (w, b) if me_white else (b, w)
    res = "W" if mine.get("result") == "win" else "L" if theirs.get("result") == "win" else "D"
    loser = theirs if res == "W" else mine if res == "L" else None
    how = RESULT_WORDS.get(loser.get("result"), loser.get("result")) if loser else RESULT_WORDS.get(mine.get("result"), mine.get("result"))
    opening, book = _opening(head.get("ECOUrl"))
    if ucis:
        book = max(book, openings.book_plies(ucis))
        if not opening:
            op = openings.opening_of(ucis)
            if op:
                opening = op[1]
    gid = game_id(g)
    local = idx.get(gid)
    return {
        "id": gid, "source": "chesscom", "url": g.get("url"), "end": g.get("end_time"),
        "timeClass": g.get("time_class"), "timeControl": g.get("time_control"), "rated": g.get("rated"),
        "white": {"name": w.get("username"), "rating": w.get("rating"), "result": w.get("result")},
        "black": {"name": b.get("username"), "rating": b.get("rating"), "result": b.get("result")},
        "myWhite": me_white, "result": res, "how": how, "termination": head.get("Termination", ""),
        "opening": opening, "eco": head.get("ECO"), "bookPlies": book, "plies": plies, "fen": g.get("fen"),
        "ccAccuracy": g.get("accuracies"), "reviewed": bool(local),
        "accW": local and local.get("accW"), "accB": local and local.get("accB"),
    }


def summary_from_review(gid, r):
    m = r.get("meta")
    if m:
        return dict(m, id=gid)
    res = r.get("result")
    mine = "W" if (res == "1-0") == r["myWhite"] and res != "1/2-1/2" else "D" if res == "1/2-1/2" else "L"
    try:
        end = int(time.mktime(time.strptime(r.get("date", ""), "%Y.%m.%d")))
    except ValueError:
        end = 0
    tc = r.get("timeControl") or ""
    base = int(tc.split("+")[0]) if tc.split("+")[0].isdigit() else 0
    tclass = "bullet" if base and base < 180 else "blitz" if base and base < 600 else "rapid" if base else "daily"
    ucis = [p["uci"] for p in r.get("plies", []) if p.get("uci")]
    opening, book = None, 0
    if ucis:
        book = max(0, openings.book_plies(ucis))
        op = openings.opening_of(ucis)
        if op:
            opening = op[1]
    return {"id": gid, "source": r.get("source", "chesscom"), "url": r.get("link"), "end": end, "timeClass": tclass, "timeControl": tc,
            "white": {"name": r["white"]}, "black": {"name": r["black"]}, "myWhite": r["myWhite"], "result": mine,
            "termination": r.get("termination", ""), "opening": opening, "bookPlies": book, "plies": len(r.get("plies", [])), "fen": r.get("finalFen")}
