#!/usr/bin/env python3
"""Local trainer app: serves review.html and connects it to your Stockfish for
live analysis, games against the computer, and instant reviews of those games.

usage: ~/stockfish/venv/bin/python trainer.py [--port 8770] [--no-browser]
Only listens on 127.0.0.1. Games you play here are saved to played.json.
"""
import argparse
import asyncio
import datetime
import io
import json
import math
import os
import random
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.parse
import uuid
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import chess
import chess.engine
import chess.pgn

import analyze_games as AG
import chesscom
import explorer
import openings
import rebook
import updater
from version import __version__

FROZEN = getattr(sys, "frozen", False)                      # running as the packaged app (PyInstaller)
HERE = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))     # read-only resources: page, photos, openings, engine


def user_dir():
    """Where the installed app keeps its own files (settings, reviews, downloads): never inside the app bundle."""
    if sys.platform == "darwin":
        return os.path.expanduser("~/Library/Application Support/Multichess")
    if sys.platform.startswith("win"):
        return os.path.join(os.environ.get("APPDATA") or os.path.expanduser("~"), "Multichess")
    return os.path.join(os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share"), "multichess")


APPDIR = user_dir() if FROZEN else HERE
LOG_FILE = os.path.join(APPDIR, "multichess.log")


def log(msg):
    """A small diagnostic log (engine restarts, slow positions, review start/end). Kept under 1 MB; see APPDIR/multichess.log."""
    try:
        os.makedirs(APPDIR, exist_ok=True)
        if os.path.exists(LOG_FILE) and os.path.getsize(LOG_FILE) > 1_000_000:
            os.replace(LOG_FILE, LOG_FILE + ".old")
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + msg + "\n")
    except OSError:
        pass
                      # writable
PLAYED = os.path.join(APPDIR, "played.json")
PIECES_DIR = os.path.join(APPDIR, "pieces")                 # sets the user adds (and, when run from source, the downloaded ones)
BUNDLED_PIECES_DIR = os.path.join(HERE, "pieces")           # sets shipped inside the packaged app
PIECE_ROOTS = [PIECES_DIR] if os.path.realpath(PIECES_DIR) == os.path.realpath(BUNDLED_PIECES_DIR) else [PIECES_DIR, BUNDLED_PIECES_DIR]
BACKGROUNDS_DIR = os.path.join(HERE, "backgrounds")


def default_engine():
    """The Stockfish that ships inside the app, else one in ~/stockfish, else whatever 'stockfish' is on the PATH."""
    exe = "stockfish.exe" if sys.platform.startswith("win") else "stockfish"
    for p in (os.path.join(HERE, "engine", exe), os.path.expanduser("~/stockfish/stockfish-macos-universal")):
        if os.path.isfile(p):
            return p
    return shutil.which("stockfish") or exe
REQUIRED_PIECES = {c + p + ".svg" for c in ("w", "b") for p in ("K", "Q", "R", "B", "N", "P")}
REVIEW_DEPTH = 14      # fallback; the real value comes from review_depth()


def review_depth():
    """Analysis depth chosen in Settings (14 fast, 16 standard, 18 deep)."""
    try:
        d = int((STORE.config() if STORE else {}).get("depth", 16))
    except (TypeError, ValueError):
        d = 16
    return max(10, min(22, d))
STORE = None          # chesscom.Store, set in main()

REBOOK_STATE = {"running": False, "done": 0, "total": 0, "changed": 0}
REBOOK_LOCK = threading.Lock()


def configure_explorer():
    if not STORE:
        return
    cfg = STORE.config()
    cache_dir = os.path.join(STORE.root, "explorer")
    explorer.configure(
        enabled=cfg.get("explorer", True) and not STORE.offline,
        token=cfg.get("lichessToken"),
        cache_dir=cache_dir,
    )


def _rebook_worker():
    def progress_cb(done, total, changed):
        with REBOOK_LOCK:
            REBOOK_STATE["done"] = done
            REBOOK_STATE["total"] = total
            REBOOK_STATE["changed"] = changed

    explorer.set_patient(True)
    try:
        rebook.rebook_all(STORE.root, explorer=True, progress_cb=progress_cb)
    finally:
        explorer.set_patient(False)
        with REBOOK_LOCK:
            REBOOK_STATE["running"] = False

# Rough strength ladder. The weak levels sample from Stockfish's top moves so they make human-looking mistakes.
LEVELS = [
    {"name": "Level 1", "elo": "about 400", "depth": 1, "multipv": 12, "temp": 380, "random": 0.15},
    {"name": "Level 2", "elo": "about 600", "depth": 1, "multipv": 10, "temp": 240, "random": 0.07},
    {"name": "Level 3", "elo": "about 800", "depth": 2, "multipv": 8, "temp": 150, "random": 0.03},
    {"name": "Level 4", "elo": "about 1000", "depth": 4, "multipv": 6, "temp": 90},
    {"name": "Level 5", "elo": "about 1200", "depth": 6, "multipv": 5, "temp": 55},
    {"name": "Level 6", "elo": "about 1400", "uci_elo": 1400},
    {"name": "Level 7", "elo": "about 1700", "uci_elo": 1700},
    {"name": "Level 8", "elo": "about 2000", "uci_elo": 2000},
    {"name": "Level 9", "elo": "about 2400", "uci_elo": 2400},
    {"name": "Level 10", "elo": "about 2600", "uci_elo": 2600},
    {"name": "Level 11", "elo": "about 2800", "uci_elo": 2800},
    {"name": "Level 12", "elo": "about 3000", "uci_elo": 3000},
    {"name": "Level 13", "elo": "about 3190 (top of the scale)", "uci_elo": 3190},
    {"name": "Level 14", "elo": "full strength", "full": True, "time": 0.6},
    {"name": "Level 15", "elo": "maximum (3 s a move)", "full": True, "time": 3.0},
]


_tl = threading.local()                       # per thread: is this thread doing background work (a review)?


class _Shared:
    """The one Stockfish process, shared by live analysis, the bot and reviews. Every engine call takes the lock for its own
    duration only, so a long review does not block the board: requests interleave position by position.

    It also looks after the process: if Stockfish dies, or one call hangs for HANG_SECS (every normal call is capped at a few
    seconds to half a minute), the process is killed and started again and the call is repeated, so a long review never freezes."""

    HANG_SECS = 100

    def __init__(self, engine, launch=None):
        self._waiting = 0                    # interactive calls (board, bot) waiting for the engine: background work lets them go first
        self._wlock = threading.Lock()
        self._e = engine
        self._launch = launch
        self._lock = threading.RLock()
        self._rlock = threading.Lock()
        self._gen = 0                        # bumps with every restart
        self._busy = 0.0                     # when the call in progress started (0 = idle)
        self.id = engine.id
        if launch:
            threading.Thread(target=self._watch, daemon=True).start()

    def _watch(self):
        while True:
            time.sleep(5)
            started = self._busy
            if started and time.time() - started > self.HANG_SECS:
                self.revive(self._gen)

    def revive(self, gen):
        """Kill the current process and start a fresh one (once per generation, whoever notices first)."""
        with self._rlock:
            if gen != self._gen or not self._launch:
                return
            old = self._e
            log("engine restart (hang or crash) - killing the old Stockfish process")
            try:
                old.transport.kill()
            except Exception:
                pass
            for attempt in range(3):
                try:
                    self._e = self._launch()
                    break
                except Exception:
                    time.sleep(1)
            else:
                raise RuntimeError("could not restart Stockfish")
            self._gen += 1

    def __getattr__(self, name):
        attr = getattr(self._e, name)
        if not callable(attr):
            return attr

        def locked(*a, **k):
            bg = getattr(_tl, "bg", False)
            for attempt in range(3):
                if bg:
                    while self._waiting:     # a move or live analysis is waiting: let it through before starting the next review position
                        time.sleep(0.02)
                else:
                    with self._wlock:
                        self._waiting += 1
                try:
                    with self._lock:
                        gen = self._gen
                        self._busy = time.time()
                        try:
                            return getattr(self._e, name)(*a, **k)
                        except (chess.engine.EngineError, OSError, TimeoutError, asyncio.TimeoutError):
                            pass             # the process died, was killed or stopped answering: restart it below and try again
                        finally:
                            self._busy = 0.0
                finally:
                    if not bg:
                        with self._wlock:
                            self._waiting -= 1
                self.revive(gen)
            raise RuntimeError("Stockfish keeps stopping")
        return locked


class _NoLock:
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class Engine:
    """A single Stockfish process (never more: they are heavy). It runs at a lower priority so the computer stays responsive."""

    def __init__(self, path, threads, hash_mb):
        extra = {}
        if sys.platform == "win32":
            # stockfish.exe is a console program: without this flag Windows opens a cmd window behind the app (0x08000000 = CREATE_NO_WINDOW).
            # It keeps normal priority: at "below normal" Windows starves it as soon as a browser or anything else is busy, and a review
            # then crawls. The computer stays responsive anyway because the engine leaves two cores free.
            extra["creationflags"] = 0x08000000

        def launch():
            # timeout=None: python-chess otherwise gives every engine call only 10 s and raises TimeoutError, which killed reviews on slow
            # or busy computers. A call that really hangs is caught by the watchdog in _Shared instead.
            raw = chess.engine.SimpleEngine.popen_uci(path, timeout=None, **extra)
            raw.configure({"Threads": threads, "Hash": hash_mb})
            try:
                os.setpriority(os.PRIO_PROCESS, raw.transport.get_pid(), 5)
            except (OSError, AttributeError):
                pass
            return raw

        raw = launch()
        self.e = _Shared(raw, launch)
        self.lock = _NoLock()                 # compatibility: locking now happens per engine call inside .e
        self.name = raw.id.get("name", "Stockfish")

    def close(self):
        try:
            self.e._e.quit()
        except Exception:
            pass


LIVE = BOT = REVIEW = None
JOBS = {}
PLAYED_LOCK = threading.Lock()
REVIEW_QUEUE = threading.Lock()


class JobCancelled(Exception):
    pass


def prune_jobs(keep=12):
    if len(JOBS) <= keep:
        return
    for jid, job in list(JOBS.items()):
        if len(JOBS) <= keep:
            break
        if job.get("done"):
            del JOBS[jid]


def white_score(score):
    w = score.white()
    return {"cp": AG.cp(score), "mate": w.mate()}


def analyse(fen, multipv=3, ms=400):
    board = chess.Board(fen)
    if board.is_game_over():
        return {"lines": [], "over": True}
    multipv = max(1, min(int(multipv), 5, board.legal_moves.count()))
    with LIVE.lock:
        infos = LIVE.e.analyse(board, chess.engine.Limit(time=max(0.05, min(float(ms), 4000) / 1000)), multipv=multipv)
    lines = []
    for info in infos:
        if not info.get("pv"):
            continue
        lines.append(dict(white_score(info["score"]), pv=[m.uci() for m in info["pv"][:12]]))
    return {"depth": infos[0].get("depth") if infos else 0, "lines": lines}


def bot_move(fen, level):
    board = chess.Board(fen)
    legal = list(board.legal_moves)
    if not legal:
        return None
    L = LEVELS[max(1, min(int(level), len(LEVELS))) - 1]
    if L.get("random") and random.random() < L["random"]:
        return random.choice(legal).uci()
    with BOT.lock:
        if "depth" in L:
            infos = BOT.e.analyse(board, chess.engine.Limit(depth=L["depth"]), multipv=min(L["multipv"], len(legal)),
                                  options={"UCI_LimitStrength": False})
            me = board.turn
            cands = [(info["pv"][0], max(-2000, min(2000, info["score"].pov(me).score(mate_score=10000))))
                     for info in infos if info.get("pv")]
            if not cands:
                return random.choice(legal).uci()
            best = max(s for _, s in cands)
            weights = [math.exp((s - best) / L["temp"]) for _, s in cands]
            return random.choices([m for m, _ in cands], weights=weights)[0].uci()
        if "uci_elo" in L:
            uci_elo = L["uci_elo"]
            bot_time = 0.3 if uci_elo < 2400 else 0.6 if uci_elo < 2800 else 1.0 if uci_elo < 3100 else 1.5
            res = BOT.e.play(board, chess.engine.Limit(time=bot_time),
                             options={"UCI_LimitStrength": True, "UCI_Elo": uci_elo})
        else:
            res = BOT.e.play(board, chess.engine.Limit(time=L.get("time", 0.6)), options={"UCI_LimitStrength": False})
    return res.move.uci() if res.move else None


def load_played():
    try:
        with open(PLAYED) as f:
            return json.load(f)
    except (OSError, ValueError):
        return []


def review_job(jid, p):
    _tl.bg = True
    depth = review_depth()
    job = JOBS[jid]
    try:
        game = chess.pgn.Game()
        h = game.headers
        h["Event"] = "Trainer game"
        h["Site"] = "Local"
        h["Date"] = datetime.date.today().strftime("%Y.%m.%d")
        h["White"], h["Black"] = p["white"], p["black"]
        h["Result"] = p.get("result", "*")
        h["Termination"] = p.get("termination", "")
        if p.get("timeControl"):
            h["TimeControl"] = p["timeControl"]
        node, board = game, chess.Board()
        for i, u in enumerate(p["moves"]):
            move = chess.Move.from_uci(u)
            if move not in board.legal_moves:
                raise ValueError(f"illegal move {u} at ply {i}")
            board.push(move)
            node = node.add_variation(move)
            clocks = p.get("clocks") or []
            if i < len(clocks) and clocks[i] is not None:
                node.set_clock(float(clocks[i]))

        job["stage"] = "queued"
        with REVIEW_QUEUE:
            job["stage"] = "moves"
            if job.get("cancel"):
                raise JobCancelled()

            def check_cancel():
                if job.get("cancel"):
                    raise JobCancelled()

            def progress(i, n):
                check_cancel()
                job["progress"] = [i, n]

            with REVIEW.lock:
                res = AG.analyze_game(game, p["me"].lower(), REVIEW.e, depth, progress=progress)
                job["progress"] = [len(p["moves"]), len(p["moves"])]
                job["stage"] = "mistakes"
                AG.enrich({"games": [res]}, REVIEW.e, depth, check=check_cancel)
        res["source"] = "played"
        res["id"] = "pl-" + jid
        res["level"] = p.get("level")
        ucis = p.get("moves", [])
        try:
            exp_book = openings.book_plies(ucis, explorer=True)
        except Exception:
            exp_book = 0
        book = max(openings.book_plies(ucis), exp_book)
        op = openings.opening_of(ucis)
        summary = {"id": res["id"], "source": "played", "end": int(datetime.datetime.now().timestamp()),
                   "timeClass": "bot", "timeControl": p.get("timeControl") or "-",
                   "white": {"name": p["white"]}, "black": {"name": p["black"]}, "myWhite": res["myWhite"],
                   "result": "D" if res["result"] == "1/2-1/2" else "W" if (res["result"] == "1-0") == res["myWhite"] else "L",
                   "termination": res["termination"], "plies": len(res["plies"]), "fen": res["finalFen"],
                   "opening": op[1] if op else None, "eco": op[0] if op else None, "bookPlies": book}
        res["meta"] = summary
        STORE.save_review(res["id"], res, {"source": "played", "summary": summary})
        job.update(done=True, game=res, gameId=res["id"])
    except JobCancelled:
        job.update(done=True, cancelled=True)
    except Exception as e:  # report to the page instead of dying silently
        job.update(done=True, error=str(e) or type(e).__name__)


RUNNING = {}            # game id -> job id, so pressing Review twice reuses the same job


NO_MOVES = "No moves were played in this game, so there is nothing to review."


def cc_review_job(jid, gid):
    _tl.bg = True                          # reviews give way to the board, the bot and live analysis
    depth = review_depth()
    job = JOBS[jid]
    try:
        user = STORE.config().get("username")
        if not user:
            raise ValueError("Set your chess.com username first.")
        raw = STORE.find_game(user, gid)
        game = chess.pgn.read_game(io.StringIO(raw["pgn"]))
        total = sum(1 for _ in game.mainline_moves()) if game else 0
        if total == 0:
            raise ValueError(NO_MOVES)                 # e.g. a draw agreed before the first move: nothing to analyse
        job["progress"] = [0, total]
        job["stage"] = "queued"
        with REVIEW_QUEUE:
            job["stage"] = "moves"
            if job.get("cancel"):
                raise JobCancelled()
            log("review %s start: %d plies, depth %s, threads %s" % (gid, total, depth, os.cpu_count()))
            t_start = time.time()

            def check_cancel():
                if job.get("cancel"):
                    raise JobCancelled()

            def progress(i, n):
                check_cancel()
                job["progress"] = [i, n]
                if i and i % 20 == 0:
                    log("review %s: %d/%d plies after %.0fs" % (gid, i, n, time.time() - t_start))

            with REVIEW.lock:
                res = AG.analyze_game(game, user.lower(), REVIEW.e, depth, progress=progress, multipv=2,
                                      on_slow=lambda ply, secs, fen: log("review %s: position hit the time cap, ply %d took %.1fs: %s" % (gid, ply, secs, fen)))
                if res is None:
                    raise ValueError("This game isn't one of yours.")
                job.update(progress=[total, total], stage="mistakes")
                AG.enrich({"games": [res]}, REVIEW.e, depth, check=check_cancel)
        meta = chesscom.summarize(raw, user, {})
        ucis = [p["uci"] for p in res.get("plies", []) if p.get("uci")]
        try:
            exp_book = openings.book_plies(ucis, explorer=True)
        except Exception:
            exp_book = 0
        book = max(meta.get("bookPlies", 0), res.get("bookPlies", 0), exp_book)
        meta["bookPlies"] = book
        res["bookPlies"] = book
        res.update(id=gid, source="chesscom", meta=meta, depth=depth)
        STORE.save_review(gid, res, {"source": "chesscom"})
        log("review %s done in %.0fs" % (gid, time.time() - t_start))
        job.update(done=True, gameId=gid)
    except JobCancelled:
        log("review %s cancelled by the user" % gid)
        job.update(done=True, cancelled=True)
    except Exception as e:
        log("review %s FAILED: %r" % (gid, e))
        job.update(done=True, error=str(e) or type(e).__name__)
    finally:
        RUNNING.pop(gid, None)


def game_moves(gid):
    """A not-yet-reviewed game: just the moves, positions and clocks, so it can be viewed before Review."""
    user = STORE.config().get("username")
    raw = STORE.find_game(user, gid)
    game = chess.pgn.read_game(io.StringIO(raw["pgn"]))
    board, plies = game.board(), []
    for node in game.mainline():
        plies.append({"fen": board.fen(), "n": board.fullmove_number, "w": board.turn == chess.WHITE,
                      "san": board.san(node.move), "uci": node.move.uci(), "clk": node.clock()})
        board.push(node.move)
    meta = chesscom.summarize(raw, user, STORE.index())
    h = game.headers
    return {"id": gid, "source": "chesscom", "meta": meta, "plies": plies, "finalFen": board.fen(),
            "white": h.get("White"), "black": h.get("Black"), "result": h.get("Result"), "termination": h.get("Termination", ""),
            "date": h.get("Date"), "timeControl": h.get("TimeControl", ""), "myWhite": meta["myWhite"], "unreviewed": True}


AVATARS = {}            # lowercase username -> avatar url (or None), also kept in data/avatars.json


def opponent_avatar(name):
    """chess.com profile picture of any player, looked up once and remembered (the app never stores it elsewhere)."""
    if not name or not re.fullmatch(r"[a-z0-9_-]{2,40}", name):
        return None
    path = os.path.join(STORE.root, "avatars.json")
    if not AVATARS:
        try:
            AVATARS.update(json.load(open(path)))
        except (OSError, ValueError):
            pass
    if name in AVATARS:
        return AVATARS[name]
    if STORE.offline:
        return None
    try:
        url = chesscom.profile(name).get("avatar")
    except Exception:
        return None             # network trouble: ask again next time instead of caching a miss
    AVATARS[name] = url
    try:
        with open(path, "w") as f:
            json.dump(AVATARS, f)
    except OSError:
        pass
    return url


PLAYERS = {}            # game id -> (white, black) lowercase names, so ownership checks don't reload every review


def _players(gid, meta):
    if gid not in PLAYERS:
        s = meta.get("summary")
        if s:
            names = (s["white"]["name"], s["black"]["name"])
        else:
            r = STORE.load_review(gid) or {}
            names = (r.get("white") or "", r.get("black") or "")
        PLAYERS[gid] = tuple((n or "").lower() for n in names)
    return PLAYERS[gid]


def is_mine(gid, meta, user):
    """A review belongs to the signed-in profile only when that player took part in the game."""
    return bool(user) and user.lower() in _players(gid, meta)


def all_reviews():
    user = STORE.config().get("username")
    out = []
    for gid, meta in STORE.index().items():
        if not is_mine(gid, meta, user):
            continue
        r = STORE.load_review(gid)
        if r:
            out.append(r)
    return out


# Your own background photos: data/custom-backgrounds/<id>.jpg (id = upload time in base 36, so they sort oldest first).
# The single photo older versions kept, data/background.jpg, is the one with id "0".
CUSTOM_BG_DIR = "custom-backgrounds"


def base36(n):
    s = ""
    while True:
        n, r = divmod(n, 36)
        s = "0123456789abcdefghijklmnopqrstuvwxyz"[r] + s
        if not n:
            return s


def custom_bg_path(bid):
    if bid == "0":
        return os.path.join(STORE.root, "background.jpg")
    if not re.fullmatch(r"[a-z0-9]{1,16}", bid or ""):
        return None
    return os.path.join(STORE.root, CUSTOM_BG_DIR, bid + ".jpg")


def custom_bg_ids():
    ids = ["0"] if os.path.exists(os.path.join(STORE.root, "background.jpg")) else []
    d = os.path.join(STORE.root, CUSTOM_BG_DIR)
    if os.path.isdir(d):
        ids += sorted((f[:-4] for f in os.listdir(d) if re.fullmatch(r"[a-z0-9]{1,16}\.jpg", f)), key=lambda x: (len(x), x))
    return ids


def history(refresh=False):
    """Pulled games + reviewed games (+ games played in the app). Nothing is fetched here except the
    months the pulled games live in (the current month is re-checked when refresh is set)."""
    cfg = STORE.config()
    user = cfg.get("username")
    if not user:
        return {"user": None, "games": []}
    idx = STORE.index()
    games, seen = [], set()
    for g in STORE.pulled_games(user):
        s = chesscom.summarize(g, user, idx)
        games.append(s)
        seen.add(s["id"])
    for gid, meta in idx.items():                   # reviewed games (chess.com or played here) not in the pulled list
        if gid in seen or not is_mine(gid, meta, user):
            continue
        if meta.get("source") == "played" and meta.get("summary"):
            s = dict(meta["summary"])
        else:
            r = STORE.load_review(gid)
            if not r:
                continue
            s = chesscom.summary_from_review(gid, r)
        s.update(reviewed=True, accW=meta.get("accW"), accB=meta.get("accB"))
        games.append(s)
    for g in games:
        g["reviewing"] = g["id"] in RUNNING
    games.sort(key=lambda g: g.get("end") or 0, reverse=True)
    return {"user": user, "profile": cfg.get("profile"), "offline": STORE.offline, "games": games,
            "pulled": len(STORE.pulled(user)), "total": STORE.total_games(user)}


PIECE_NAMES = [c + p for c in "wb" for p in "KQRBNP"]
MAX_PIECE_FILE = 1_500_000


def _set_ext(path):
    """'svg' or 'png' when the folder holds all twelve pieces in one of those formats, else None."""
    try:
        files = set(os.listdir(path))
    except OSError:
        return None
    for ext in ("svg", "png"):
        if all(n + "." + ext in files for n in PIECE_NAMES):
            return ext
    return None


def _set_version(path):
    """Changes whenever a file in the set changes; the UI puts it in the image address so the images can be cached."""
    try:
        return int(max(os.path.getmtime(os.path.join(path, n)) for n in os.listdir(path)))
    except (OSError, ValueError):
        return 0


def list_piece_sets():
    ext, ver, custom = {}, {}, []
    for root in PIECE_ROOTS:
        if not os.path.isdir(root):
            continue
        for entry in sorted(os.listdir(root)):
            p = os.path.join(root, entry)
            if os.path.isdir(p) and re.fullmatch(r"[a-z0-9-]+", entry) and entry not in ext:
                e = _set_ext(p)
                if e:
                    ext[entry] = e
                    ver[entry] = _set_version(p)
                    if os.path.exists(os.path.join(p, ".custom")):
                        custom.append(entry)
    return {"sets": sorted(ext), "ext": ext, "ver": ver, "custom": sorted(custom)}


def save_piece_set(name, files):
    """Store a piece set the user made: twelve images wK wQ wR wB wN wP bK bQ bR bB bN bP, all .svg or all .png."""
    import base64
    slug = re.sub(r"[^a-z0-9-]+", "-", str(name).strip().lower()).strip("-")[:24]
    if len(slug) < 2:
        raise ValueError("Give the set a name (letters and numbers).")
    if slug == "classic":
        raise ValueError("That name is taken.")
    for root in PIECE_ROOTS:                                    # never replace a built-in set
        if os.path.isdir(os.path.join(root, slug)) and not os.path.exists(os.path.join(root, slug, ".custom")):
            raise ValueError("A built-in set already uses that name; pick another.")
    exts = {str(k).rsplit(".", 1)[-1].lower() for k in files}
    if len(exts) != 1 or not exts <= {"svg", "png"}:
        raise ValueError("Use twelve .svg files or twelve .png files, not a mix.")
    ext = exts.pop()
    data = {}
    for key, b64 in files.items():
        m = re.fullmatch(r"([wb])([kqrbnp])\.(svg|png)", str(key).lower())
        if not m:
            raise ValueError("Unknown file name: %s" % key)
        raw = base64.b64decode(str(b64).split(",")[-1], validate=False)
        if len(raw) > MAX_PIECE_FILE:
            raise ValueError("%s is too big (max 1.5 MB)." % key)
        if ext == "png" and not raw.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("%s is not a PNG image." % key)
        if ext == "svg" and b"<svg" not in raw[:4096].lower() and b"<svg" not in raw.lower():
            raise ValueError("%s is not an SVG image." % key)
        data[m.group(1) + m.group(2).upper()] = raw
    missing = [n for n in PIECE_NAMES if n not in data]
    if missing:
        raise ValueError("Missing: " + ", ".join(n + "." + ext for n in missing))
    folder = os.path.join(PIECES_DIR, slug)
    os.makedirs(folder, exist_ok=True)
    for n, raw in data.items():
        with open(os.path.join(folder, n + "." + ext), "wb") as f:
            f.write(raw)
    for old in os.listdir(folder):                              # replacing a set: drop files of the other format
        if old.endswith(".svg" if ext == "png" else ".png"):
            os.remove(os.path.join(folder, old))
    open(os.path.join(folder, ".custom"), "w").write("custom piece set added in Multichess\n")
    return dict(list_piece_sets(), saved=slug)


def open_piece_guide(lang):
    """Open the "make your own piece set" PDF in the language of the interface with the computer's own PDF viewer."""
    code = {"uz": "UZ", "ru": "RU"}.get(str(lang), "EN")
    for root in (os.path.join(HERE, "guides"), os.path.join(HERE, "docs")):      # packaged app / running from source
        path = os.path.join(root, f"Multichess-Piece-Set-Guide-{code}.pdf")
        if os.path.isfile(path):
            break
    else:
        raise ValueError("The guide is missing from this installation.")
    if sys.platform == "darwin":
        subprocess.Popen(["open", path])
    elif sys.platform.startswith("win"):
        os.startfile(path)                                     # noqa: the default PDF app (Edge if nothing else)
    else:
        env = dict(os.environ)                                 # the bundled libraries must not leak into the viewer
        env["LD_LIBRARY_PATH"] = env.get("LD_LIBRARY_PATH_ORIG", "")
        subprocess.Popen(["xdg-open", path], env=env, start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return {"ok": True}


def delete_piece_set(name):
    slug = re.sub(r"[^a-z0-9-]+", "", str(name))
    folder = os.path.join(PIECES_DIR, slug)
    if not slug or not os.path.exists(os.path.join(folder, ".custom")):
        raise ValueError("Only sets you added yourself can be removed.")
    shutil.rmtree(folder)
    return list_piece_sets()




class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def send_json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(n) or b"{}")

    def do_HEAD(self):
        # Linux's gio/xdg-open probes a web address with HEAD before opening the browser; answer it so the page opens
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()

    def do_GET(self):
        path = self.path.split("?")[0]
        if path in ("/", "/review.html"):
            with open(os.path.join(HERE, "review.html"), "rb") as f:
                data = f.read()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)
        elif path == "/favicon.svg":
            import chess.svg as csvg
            body = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45">{csvg.PIECES["N"]}</svg>'.encode()
            self.send_response(200)
            self.send_header("Content-Type", "image/svg+xml")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif path == "/api/ping":
            self.send_json({"ok": True, "engine": LIVE.name, "levels": LEVELS, "version": __version__})
        elif path == "/api/config":
            cfg = dict(STORE.config())
            cfg["hasLichessToken"] = bool(cfg.get("lichessToken"))
            cfg.pop("lichessToken", None)
            self.send_json(cfg)
        elif path == "/api/avatar":
            name = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("u", [""])[0].strip().lower()
            self.send_json({"avatar": opponent_avatar(name)})
        elif path == "/api/storage":
            self.send_json(STORE.storage())
        elif path == "/api/alive":
            ALIVE["t"] = time.time()
            self.send_json({"ok": True})
        elif path == "/api/update":
            self.send_json(updater.check())
        elif path == "/api/update-status":
            self.send_json(updater.status())
        elif path == "/api/rebook-status":
            with REBOOK_LOCK:
                st = dict(REBOOK_STATE)
            st["explorer"] = explorer.status()
            self.send_json(st)
        elif path == "/api/background":
            bg = custom_bg_path(urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("id", ["0"])[0])
            if not bg or not os.path.exists(bg):
                self.send_json({"error": "no background"}, 404)
                return
            with open(bg, "rb") as f:
                data = f.read()
            self.send_response(200)
            self.send_header("Content-Type", "image/jpeg")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "max-age=31536000")
            self.end_headers()
            self.wfile.write(data)
        elif path == "/api/history":
            try:
                self.send_json(history("refresh=1" in self.path))
            except chesscom.NotFound as e:
                self.send_json({"error": str(e)}, 404)
            except Exception as e:
                self.send_json({"error": "Couldn't reach chess.com: " + str(e)}, 502)
        elif path == "/api/game":
            try:
                self.send_json(game_moves(self.path.partition("id=")[2]))
            except chesscom.NotFound as e:
                self.send_json({"error": str(e)}, 404)
        elif path == "/api/reviews":
            self.send_json(all_reviews())
        elif path == "/api/review-data":
            gid = self.path.partition("id=")[2]
            r = STORE.load_review(gid)
            self.send_json(r if r else {"error": "not reviewed yet"}, 200 if r else 404)
        elif path == "/api/played":
            with PLAYED_LOCK:
                self.send_json(load_played())
        elif path == "/api/job":
            jid = self.path.partition("id=")[2]
            job = JOBS.get(jid)
            self.send_json(job if job else {"error": "unknown job"}, 200 if job else 404)
        elif path == "/api/pieces":
            self.send_json(list_piece_sets())
        elif path.startswith("/pieces/"):
            m = re.fullmatch(r"^/pieces/([a-z0-9-]+)/([wb][KQRBNP])\.(svg|png)$", path)
            if not m:
                self.send_json({"error": "not found"}, 404)
                return
            set_name, file_name = m.group(1), m.group(2) + "." + m.group(3)
            real_file_path = None
            for root in PIECE_ROOTS:                      # the user's own copy wins over the bundled one
                candidate = os.path.realpath(os.path.join(root, set_name, file_name))
                if candidate.startswith(os.path.realpath(root) + os.sep) and os.path.isfile(candidate):
                    real_file_path = candidate
                    break
            if real_file_path is None:
                self.send_json({"error": "not found"}, 404)
                return
            with open(real_file_path, "rb") as f:
                data = f.read()
            self.send_response(200)
            self.send_header("Content-Type", "image/png" if file_name.endswith(".png") else "image/svg+xml")
            self.send_header("Content-Length", str(len(data)))
            # an address with ?v= names one version of the set, so the browser may keep it: the board rebuilds its pieces on
            # every move, and with no-cache WebKit downloaded them again each time and showed empty squares meanwhile.
            # Without v= a custom set can still be replaced under the same name.
            versioned = "v=" in self.path.partition("?")[2]
            self.send_header("Cache-Control", "max-age=31536000, immutable" if versioned else "no-cache")
            # an uploaded SVG is only ever shown as an image; if someone opens its address directly, it still may not run anything
            self.send_header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox")
            self.end_headers()
            self.wfile.write(data)
        elif path == "/api/backgrounds":
            scenes = set()
            if os.path.isdir(BACKGROUNDS_DIR):
                for entry in os.listdir(BACKGROUNDS_DIR):
                    stem, ext = os.path.splitext(entry)
                    if ext in (".jpg", ".svg") and not stem.endswith("-t") and re.fullmatch(r"[a-z0-9-]+", stem):
                        scenes.add(stem)
            customs = custom_bg_ids()
            self.send_json({"scenes": sorted(scenes), "custom": bool(customs), "customs": customs})
        elif path.startswith("/backgrounds/"):
            m = re.fullmatch(r"^/backgrounds/([a-z0-9-]+)\.(svg|jpg)$", path)
            if not m:
                self.send_json({"error": "not found"}, 404)
                return
            stem, ext = m.group(1), m.group(2)
            file_path = os.path.join(BACKGROUNDS_DIR, stem + "." + ext)
            real_bg_dir = os.path.realpath(BACKGROUNDS_DIR)
            real_file_path = os.path.realpath(file_path)
            if not (real_file_path.startswith(real_bg_dir + os.sep) and os.path.isfile(real_file_path)):
                self.send_json({"error": "not found"}, 404)
                return
            with open(real_file_path, "rb") as f:
                data = f.read()
            self.send_response(200)
            self.send_header("Content-Type", "image/jpeg" if ext == "jpg" else "image/svg+xml")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "max-age=86400")
            self.end_headers()
            self.wfile.write(data)
        else:
            self.send_json({"error": "not found"}, 404)

    def do_POST(self):
        try:
            p = self.body()
            if self.path == "/api/analyse":
                self.send_json(analyse(p["fen"], p.get("multipv", 3), p.get("ms", 400)))
            elif self.path == "/api/pieces-upload":
                self.send_json(save_piece_set(p.get("name", ""), p.get("files") or {}))
            elif self.path == "/api/pieces-delete":
                self.send_json(delete_piece_set(p.get("name", "")))
            elif self.path == "/api/piece-guide":
                self.send_json(open_piece_guide(p.get("lang", "en")))
            elif self.path == "/api/job-cancel":
                job = JOBS.get(p.get("job", ""))
                if job:
                    job["cancel"] = True
                self.send_json({"ok": True})
            elif self.path == "/api/update-install":
                if any(not j.get("done") for j in JOBS.values()):
                    raise ValueError("A game review is still running. Wait for it to finish or cancel it, then update.")
                updater.start_install(quit_app)
                self.send_json({"ok": True})
            elif self.path == "/api/bot":
                self.send_json({"uci": bot_move(p["fen"], p.get("level", 4))})
            elif self.path == "/api/config":
                cfg = dict(STORE.config())
                if "removeAccount" in p and isinstance(p["removeAccount"], str):
                    rem_user = p["removeAccount"].strip().lower()
                    remaining = [a for a in cfg.get("accounts", []) if a.get("username", "").lower() != rem_user]
                    cfg["accounts"] = remaining
                    if (cfg.get("username") or "").lower() == rem_user:
                        if remaining:
                            next_user = remaining[0]["username"]
                            try:
                                prof = chesscom.profile(next_user)
                            except Exception:
                                prof = {"username": next_user, "avatar": remaining[0].get("avatar")}
                            cfg["username"] = prof["username"]
                            cfg["profile"] = prof
                            remaining[0]["avatar"] = prof.get("avatar")
                        else:
                            cfg["username"] = None
                            cfg["profile"] = None
                if "username" in p and p["username"].strip():
                    new_user = p["username"].strip()
                    try:
                        prof = chesscom.profile(new_user)
                    except Exception as e:
                        if STORE.offline:
                            known = next((a for a in cfg.get("accounts", []) if a.get("username", "").lower() == new_user.lower()), None)
                            if known:
                                prof = {"username": known["username"], "avatar": known.get("avatar")}
                            elif (cfg.get("username") or "").lower() == new_user.lower() and cfg.get("profile"):
                                prof = cfg["profile"]
                            else:
                                raise
                        else:
                            raise
                    cfg["username"] = prof["username"]
                    cfg["profile"] = prof
                    accounts = cfg.get("accounts", [])
                    found = False
                    for acc in accounts:
                        if acc.get("username", "").lower() == prof["username"].lower():
                            acc["username"] = prof["username"]
                            acc["avatar"] = prof.get("avatar")
                            found = True
                            break
                    if not found:
                        accounts.append({"username": prof["username"], "avatar": prof.get("avatar")})
                    cfg["accounts"] = accounts
                if "explorer" in p:
                    cfg["explorer"] = bool(p["explorer"])
                if "depth" in p:
                    cfg["depth"] = max(10, min(22, int(p["depth"])))
                if "lichessToken" in p:
                    tok = p["lichessToken"].strip() if isinstance(p["lichessToken"], str) else ""
                    if tok:
                        cfg["lichessToken"] = tok
                    else:
                        cfg.pop("lichessToken", None)
                STORE.save_config(cfg)
                configure_explorer()
                resp = dict(cfg)
                resp["hasLichessToken"] = bool(resp.get("lichessToken"))
                resp.pop("lichessToken", None)
                self.send_json(resp)
            elif self.path == "/api/background":
                import base64
                head, _, b64 = p.get("data", "").partition(",")
                if not head.startswith("data:image/jpeg") or len(b64) > 12_000_000:
                    raise ValueError("Send a JPEG under 9 MB.")
                if len(custom_bg_ids()) >= 24:
                    raise ValueError("You have 24 photos already: delete one first.")
                bid = base36(int(time.time() * 1000))
                os.makedirs(os.path.join(STORE.root, CUSTOM_BG_DIR), exist_ok=True)
                with open(custom_bg_path(bid), "wb") as f:
                    f.write(base64.b64decode(b64))
                self.send_json({"ok": True, "id": bid, "customs": custom_bg_ids()})
            elif self.path == "/api/background-delete":
                bg = custom_bg_path(str(p.get("id", "0")))
                if bg and os.path.exists(bg):
                    os.remove(bg)
                self.send_json({"ok": True, "customs": custom_bg_ids()})
            elif self.path == "/api/pull":
                user = STORE.config().get("username")
                if not user:
                    raise ValueError("Set your chess.com username first.")
                added = STORE.pull(user, p.get("count", 20), skip_ids=STORE.index().keys(), only_newer=bool(p.get("sync")))
                self.send_json({"added": len(added), "history": history()})
            elif self.path == "/api/review-game":
                gid = p.get("id", "")
                if STORE.has_review(gid):
                    old = STORE.load_review(gid)
                    if old is not None and not old.get("plies"):          # an empty review saved by an earlier version
                        raise ValueError(NO_MOVES)
                    self.send_json({"cached": True, "gameId": gid})
                elif gid in RUNNING:
                    self.send_json({"job": RUNNING[gid]})
                else:
                    prune_jobs()
                    jid = uuid.uuid4().hex[:12]
                    JOBS[jid] = {"id": jid, "done": False, "progress": [0, 0], "stage": "moves", "gameId": gid}
                    RUNNING[gid] = jid
                    threading.Thread(target=cc_review_job, args=(jid, gid), daemon=True).start()
                    self.send_json({"job": jid})
            elif self.path == "/api/review":
                prune_jobs()
                jid = uuid.uuid4().hex[:12]
                JOBS[jid] = {"id": jid, "done": False, "progress": [0, len(p.get("moves", []))], "stage": "moves"}
                threading.Thread(target=review_job, args=(jid, p), daemon=True).start()
                self.send_json({"job": jid})
            elif self.path == "/api/book":
                ucis = p.get("ucis", [])
                fen = p.get("fen")
                use_exp = bool(p.get("explorer", False))
                plies = openings.book_plies(ucis, start_fen=fen, explorer=use_exp)
                op = openings.opening_of(ucis, start_fen=fen)
                self.send_json({"plies": plies, "opening": [op[0], op[1]] if op else None})
            elif self.path == "/api/clean-cache":
                freed = STORE.clean_cache(max_age_days=0 if p.get("all") else 7)
                self.send_json({"freed": freed, "storage": STORE.storage()})
            elif self.path == "/api/rebook":
                with REBOOK_LOCK:
                    if not REBOOK_STATE["running"]:
                        REBOOK_STATE["running"] = True
                        REBOOK_STATE["done"] = 0
                        REBOOK_STATE["total"] = 0
                        REBOOK_STATE["changed"] = 0
                        threading.Thread(target=_rebook_worker, daemon=True).start()
                self.send_json({"ok": True})
            else:
                self.send_json({"error": "not found"}, 404)
        except chesscom.NotFound as e:
            self.send_json({"error": str(e)}, 404)
        except Exception as e:
            self.send_json({"error": str(e)}, 400)


def engine_threads(cores):
    """Leave enough CPU for the system: 1-3 threads on small machines, up to 8 on large ones."""
    return max(1, cores - 1) if cores <= 4 else min(8, cores - 2)


def serve(port, data_dir, engine_path=None, offline=False):
    """Start everything (store, one Stockfish, HTTP server on 127.0.0.1) and return the server; the caller runs serve_forever()."""
    global LIVE, BOT, REVIEW, STORE
    os.makedirs(APPDIR, exist_ok=True)
    STORE = chesscom.Store(data_dir, offline=offline)
    STORE.refresh_accuracies()
    STORE.clean_cache()                 # month downloads older than a week are only a cache
    configure_explorer()
    cores = os.cpu_count() or 4
    LIVE = BOT = REVIEW = Engine(engine_path or default_engine(), engine_threads(cores), 512)     # one process for everything
    return ThreadingHTTPServer(("127.0.0.1", port), Handler)


ALIVE = {"t": 0.0}                                # last time a page said hello (used when the app runs in the browser)


def quit_app():
    """Leave right away (used after an update installer has been started): close the engine, then end the process."""
    try:
        shutdown_engine()
    finally:
        os._exit(0)


def shutdown_engine():
    if LIVE:
        LIVE.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8770)
    ap.add_argument("--engine", default=None, help="path to Stockfish (default: the bundled one, else ~/stockfish, else PATH)")
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--data", default=os.path.join(APPDIR, "data"), help="settings, cached archives and reviews")
    ap.add_argument("--offline", action="store_true", help="use only cached chess.com data, never the network")
    args = ap.parse_args()
    server = serve(args.port, args.data, args.engine, args.offline)
    url = f"http://127.0.0.1:{args.port}/"
    print(f"Chess trainer running at {url}  (Ctrl+C to stop)", flush=True)
    if not args.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        shutdown_engine()


if __name__ == "__main__":
    main()
