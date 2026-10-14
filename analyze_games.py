#!/usr/bin/env python3
"""Analyze a user's games with a local Stockfish and build an interactive training page.

usage:
  analyze_games.py games.pgn USERNAME [--depth 16] [--last 20]   # full analysis
  analyze_games.py --from-json review.json                       # only redo the puzzle/enrich step
writes review.html (+ review.json) next to this script
"""
import argparse
import json
import time
import os
import sys

import chess
import chess.engine
import chess.pgn

import chesscom
import openings

HERE = os.path.dirname(os.path.abspath(__file__))
MATE = 10000
CLAMP = 1000
ALT_MARGIN = 60          # a different move within this many cp of the best one also counts as correct
PUZZLE_MIN_LOSS = 100
VAL = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9}


def cp(score):
    return max(-CLAMP, min(CLAMP, score.white().score(mate_score=MATE)))


def pov_cp(score, color):
    return max(-CLAMP, min(CLAMP, score.pov(color).score(mate_score=MATE)))


# ---------------------------------------------------------------- full analysis

def analyze_game(game, username, engine, depth, progress=None, multipv=1, on_slow=None):
    white = game.headers.get("White", "").lower()
    black = game.headers.get("Black", "").lower()
    if username not in (white, black):
        return None
    me = chess.WHITE if white == username else chess.BLACK

    board = game.board()
    steps = []
    # Depth is the aim, but one stubborn position (or a slow computer) must not drag a review out for an hour: every position also gets
    # a time budget that shrinks as the game gets longer (10 s for a short game, 2 s once it passes 150 plies). A fast machine reaches
    # the depth long before the budget; a slow one simply stops a little shallower.
    total = sum(1 for _ in game.mainline_moves())
    limit = chess.engine.Limit(depth=depth, time=max(2.0, min(10.0, 300.0 / max(1, total))))
    # multipv=2 also records the second-best line, which the page uses to spot "Great" (only-move) finds
    def look(b, lim=limit):
        t0 = time.time()
        try:
            r = engine.analyse(b, lim, multipv=multipv) if multipv > 1 else [engine.analyse(b, lim)]
        except Exception:
            # the engine failed even after restarting: take a quick, shallow look at this position rather than losing the whole review
            quick = chess.engine.Limit(depth=8, time=1.5)
            r = engine.analyse(b, quick, multipv=multipv) if multipv > 1 else [engine.analyse(b, quick)]
        if on_slow and time.time() - t0 >= lim.time - 0.3:
            on_slow(len(steps), time.time() - t0, b.fen())          # this position used up its whole time budget (stopped before reaching the depth)
        return r
    multis = [look(board)]
    for node in game.mainline():
        if progress:
            progress(len(steps), total)
        move = node.move
        steps.append({"fen": board.fen(), "turn": board.turn, "number": board.fullmove_number,
                      "san": board.san(move), "uci": move.uci(), "move": move, "clock": node.clock()})
        board.push(move)
        steps[-1]["after_over"] = board.is_game_over()
        # Win probability is saturated beyond ~900 cp so deeper search changes nothing.
        cur_limit = chess.engine.Limit(depth=min(depth, 12), time=min(limit.time, 1.0)) if abs(cp(multis[-1][0]["score"])) >= 900 else limit
        multis.append(look(board, cur_limit) if not board.is_game_over() else [engine.analyse(board, cur_limit)])
    infos = [m[0] for m in multis]

    plies = []
    for i, s in enumerate(steps):
        pv = infos[i].get("pv") or []
        best_move = pv[0] if pv else None
        pv_board = chess.Board(s["fen"])
        pv_san = []
        for m in pv[:6]:
            pv_san.append(pv_board.san(m))
            pv_board.push(m)
        mine = s["turn"] == me
        loss = None
        if mine:
            sign = 1 if s["turn"] == chess.WHITE else -1
            before, after = cp(infos[i]["score"]), cp(infos[i + 1]["score"])
            loss = 0 if s["move"] == best_move else max(0, sign * (before - after))
        after_info = infos[i + 1] if i + 1 < len(infos) else None
        after_data = {"score": after_info["score"], "pv": list(after_info.get("pv") or [])[:8]} if (not s.get("after_over") and after_info and "score" in after_info) else None
        plies.append({"fen": s["fen"], "n": s["number"], "w": s["turn"] == chess.WHITE,
                      "san": s["san"], "uci": s["uci"], "ev": cp(infos[i]["score"]),
                      "best": best_move.uci() if best_move else None,
                      "bestSan": pv_san[0] if pv_san else None, "pv": pv_san,
                      "loss": loss, "mine": mine, "clk": s["clock"], "_after": after_data})
        if len(multis[i]) > 1 and multis[i][1].get("pv"):
            plies[-1]["ev2"] = cp(multis[i][1]["score"])

    h = game.headers
    opening, eco_book = chesscom._opening(h.get("ECOUrl"))
    ucis = [s["uci"] for s in steps]
    try:
        exp_book = openings.book_plies(ucis, explorer=True)
    except Exception:
        exp_book = 0
    book = max(eco_book, openings.book_plies(ucis), exp_book)
    if not opening:
        op = openings.opening_of(ucis)
        if op:
            opening = op[1]
    meta = {"white": {"name": h.get("White")}, "black": {"name": h.get("Black")},
            "myWhite": me == chess.WHITE, "result": h.get("Result"),
            "termination": h.get("Termination", ""), "opening": opening, "eco": h.get("ECO"),
            "bookPlies": book, "plies": len(plies), "fen": board.fen()}
    return {"white": h.get("White"), "black": h.get("Black"), "result": h.get("Result"),
            "termination": h.get("Termination", ""), "date": h.get("Date"), "link": h.get("Link", ""),
            "timeControl": h.get("TimeControl", ""), "myWhite": me == chess.WHITE,
            "finalFen": board.fen(), "finalEv": cp(infos[-1]["score"]), "plies": plies,
            "meta": meta, "bookPlies": book}


# ---------------------------------------------------------------- puzzle enrichment

def material(board, color):
    return sum(VAL.get(p.piece_type, 0) * (1 if p.color == color else -1) for p in board.piece_map().values())


def play_line(board, moves, limit=8):
    """Push engine moves, return [{san, uci, fen}] with the fen *after* each move."""
    b, out = board.copy(), []
    for m in moves[:limit]:
        out.append({"san": b.san(m), "uci": m.uci()})
        b.push(m)
        out[-1]["fen"] = b.fen()
    return out


def enrich_ply(engine, depth, ply, me):
    board = chess.Board(ply["fen"])
    played = chess.Move.from_uci(ply["uci"])
    limit = chess.engine.Limit(depth=depth, time=8)       # depth is the aim; the time cap keeps a freak position from stalling the puzzle pass

    multi = engine.analyse(board, limit, multipv=4)
    top = multi[0]
    top_score = pov_cp(top["score"], me)
    alts = []
    for info in multi:
        if not info.get("pv"):
            continue
        m = info["pv"][0]
        if pov_cp(info["score"], me) >= top_score - ALT_MARGIN:
            alts.append(m.uci())
    if ply["best"] and ply["best"] not in alts:
        alts.insert(0, ply["best"])

    after = board.copy()
    after.push(played)
    if after.is_game_over():
        ref = None
    elif ply.get("_after") is not None:
        ref = {"score": ply["_after"]["score"], "pv": list(ply["_after"].get("pv") or [])}
    else:
        ref = engine.analyse(after, limit)
    ref_score = pov_cp(ref["score"], me) if ref else 0
    # deeper/multipv look says the game move was fine after all -> not a fair puzzle
    valid = played.uci() not in alts and (top_score - ref_score) >= PUZZLE_MIN_LOSS * 0.8

    best_pv = top.get("pv") or []
    ref_pv = (ref.get("pv") or []) if ref else []
    best_line = play_line(board, best_pv)
    ref_line = play_line(after, ref_pv)

    clk = ply.get("clk")
    pz = {"legal": [m.uci() for m in board.legal_moves], "alts": alts, "valid": valid,
          "bestLine": best_line, "refLine": ref_line, "evBefore": top_score, "evAfter": ref_score,
          "timeTrouble": clk is not None and clk < 30}
    pz["theme"], pz["text"], pz["tk"], pz["ta"] = classify(ply, pz, me)
    return pz


def settled_material(board, moves, me):
    """Material for `me` at the last quiet point of a line (not in the middle of an exchange)."""
    b, vals, caps = board.copy(), [material(board, me)], []
    for m in moves:
        caps.append(b.is_capture(m))
        b.push(m)
        vals.append(material(b, me))
    for k in range(len(moves), -1, -1):
        if (k == len(moves) and (k == 0 or not caps[k - 1])) or (k < len(moves) and not caps[k]):
            return vals[k]
    return vals[0]


def forked(board, move, victim_color):
    """Pieces of `victim_color` that the piece making `move` really forks: each target is the king,
    worth more than the attacker, or undefended (and not a pawn)."""
    b = board.copy()
    b.push(move)
    attacker = b.piece_at(move.to_square)
    av = VAL.get(attacker.piece_type, 0) if attacker else 0
    out = []
    for sq in b.attacks(move.to_square):
        p = b.piece_at(sq)
        if not p or p.color != victim_color or p.piece_type == chess.PAWN:
            continue
        if p.piece_type == chess.KING or VAL[p.piece_type] > av or not b.attackers(victim_color, sq):
            out.append(p)
    return out if len(out) >= 2 else []


def newly_pinned(board, move, color):
    """A valuable `color` piece that becomes pinned to its king by `move` (None if none)."""
    b = board.copy()
    b.push(move)
    for sq, p in b.piece_map().items():
        if p.color == color and VAL.get(p.piece_type, 0) >= 3 and b.is_pinned(color, sq) and not board.is_pinned(color, sq):
            return p
    return None


def piece_list(pieces):
    names = [chess.piece_name(p.piece_type) for p in pieces]
    return " and ".join([", ".join(names[:-1]), names[-1]] if len(names) > 2 else names)


COACH_EN = json.load(open(os.path.join(HERE, "i18n", "coach_en.json"), encoding="utf-8"))


def render_en(key, args):
    """English text for a coach key; the page renders the same key in the chosen language."""
    def fmt(k, v):
        if k in ("lost", "gained"):
            return COACH_EN["pts.one" if v == 1 else "pts.other"].format(n=v)
        if k in ("a", "b"):
            return f"{v:+.1f}"
        if k == "pieces":
            return f" {COACH_EN['and']} ".join([", ".join(v[:-1]), v[-1]] if len(v) > 2 else v)
        return v
    return COACH_EN["coach." + key].format(**{k: fmt(k, v) for k, v in args.items()})


def classify(ply, pz, me):
    """Name the mistake and explain it. Pure: uses only the stored lines.
    Returns (theme, english text, text key, text args) so the page can show it in any language."""
    theme, key, args = _explain(ply, pz, me)
    return theme, render_en(key, args), key, args


def _explain(ply, pz, me):
    board = chess.Board(ply["fen"])
    played = chess.Move.from_uci(ply["uci"])
    after = board.copy()
    after.push(played)
    best = [chess.Move.from_uci(m["uci"]) for m in pz["bestLine"]]
    ref = [chess.Move.from_uci(m["uci"]) for m in pz["refLine"]]
    san = ply["san"]
    best_san = pz["bestLine"][0]["san"] if pz["bestLine"] else ply.get("bestSan")
    ref_san = pz["refLine"][0]["san"] if pz["refLine"] else None
    a, b = pz["evBefore"] / 100, pz["evAfter"] / 100
    pname = lambda p: chess.piece_name(p.piece_type)

    m0 = material(board, me)
    lost = m0 - settled_material(after, ref, me) if ref else 0
    gained = settled_material(board, best, me) - m0 if best else 0

    if pz["refLine"] and pz["refLine"][-1]["san"].endswith("#"):
        return "allowed_mate", "allowed_mate", {"san": san, "n": (len(pz["refLine"]) + 1) // 2, "line": " ".join(x["san"] for x in pz["refLine"])}
    if pz["bestLine"] and pz["bestLine"][-1]["san"].endswith("#"):
        return "missed_mate", "missed_mate", {"n": (len(pz["bestLine"]) + 1) // 2, "line": " ".join(x["san"] for x in pz["bestLine"])}

    reply = ref[0] if ref else None
    if reply is not None and lost >= 2:
        victim = after.piece_at(reply.to_square)
        attacker = after.piece_at(reply.from_square)
        if after.is_capture(reply) and victim and VAL.get(victim.piece_type, 0) >= 3:
            piece, sq = pname(victim), chess.square_name(reply.to_square)
            defended = bool(after.attackers(me, reply.to_square))
            cheaper = attacker and VAL.get(attacker.piece_type, 0) < VAL[victim.piece_type]
            if defended and not cheaper:
                pass                                   # a fair-looking capture: it's a tactic, handled below
            elif reply.to_square == played.to_square and board.is_capture(played):
                return "hung_piece", "hung_grab", {"san": san, "piece": piece, "reply": ref_san, "lost": lost}
            elif reply.to_square == played.to_square:
                return "hung_piece", "hung_moved", {"san": san, "piece": piece, "sq": sq, "reply": ref_san}
            elif board.piece_at(reply.to_square) == victim and board.is_attacked_by(not me, reply.to_square):
                return "ignored_threat", "ignored_threat", {"san": san, "piece": piece, "sq": sq, "reply": ref_san}
            else:
                return "hung_piece", "hung_undefended" if not defended else "hung_cheaper", {"san": san, "piece": piece, "sq": sq, "reply": ref_san}
        fork = forked(after, reply, me)
        if fork:
            return "fell_for_tactic", "fork", {"san": san, "reply": ref_san, "pieces": [pname(p) for p in fork], "lost": lost}
        if reply.promotion:
            return "fell_for_tactic", "promotion", {"san": san, "reply": ref_san, "lost": lost}
        pinned = newly_pinned(after, reply, me)
        if pinned:
            return "fell_for_tactic", "pin", {"san": san, "reply": ref_san, "piece": pname(pinned), "lost": lost}
        if after.gives_check(reply):
            return "fell_for_tactic", "check_wins", {"san": san, "reply": ref_san, "lost": lost}
        if after.is_capture(reply):
            return "fell_for_tactic", "exchanges", {"san": san, "reply": ref_san, "lost": lost}
        return "fell_for_tactic", "tactic", {"san": san, "reply": ref_san, "lost": lost}

    if best and gained >= 1 and board.is_capture(best[0]):
        victim = "pawn" if board.is_en_passant(best[0]) else pname(board.piece_at(best[0].to_square))
        return "missed_material", "missed_capture", {"best": best_san, "piece": victim, "gained": gained}
    if best and gained >= 2:
        fork = forked(board, best[0], not me)
        if fork:
            return "missed_tactic", "missed_fork", {"best": best_san, "pieces": [pname(p) for p in fork], "gained": gained}
        return "missed_tactic", "missed_tactic", {"best": best_san, "gained": gained}
    if lost >= 1:
        return "lost_pawn", "lost_pawn", {"san": san, "reply": ref_san, "lost": lost, "best": best_san}
    if a >= 3:
        return "positional", "pos_winning", {"best": best_san, "san": san, "a": a, "b": b}
    if b <= -3 and a > -1.5:
        return "positional", "pos_turned", {"san": san, "a": a, "b": b, "best": best_san}
    return "positional", "pos_generic", {"best": best_san, "a": a, "b": b, "san": san}


def enrich(data, engine, depth, check=None):
    total = sum(1 for g in data["games"] for p in g["plies"]
                if p["mine"] and p["loss"] is not None and p["loss"] >= PUZZLE_MIN_LOSS and p["best"])
    done = 0
    try:
        for g in data["games"]:
            me = chess.WHITE if g["myWhite"] else chess.BLACK
            for p in g["plies"]:
                if p["mine"] and p["loss"] is not None and p["loss"] >= PUZZLE_MIN_LOSS and p["best"]:
                    if check:
                        check()
                    p["pz"] = enrich_ply(engine, depth, p, me)
                    done += 1
                    if done % 10 == 0 or done == total:
                        print(f"enriched {done}/{total} mistake positions", flush=True)
            for p in g["plies"]:
                p.pop("_after", None)
    finally:
        for g in data.get("games", []):
            for p in g.get("plies", []):
                p.pop("_after", None)


# ---------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pgn", nargs="?")
    ap.add_argument("username", nargs="?")
    ap.add_argument("--from-json")
    ap.add_argument("--engine", default=os.path.expanduser("~/stockfish/stockfish-macos-universal"))
    ap.add_argument("--depth", type=int, default=16)
    ap.add_argument("--last", type=int, default=20)
    ap.add_argument("--threads", type=int, default=8)
    ap.add_argument("--hash", type=int, default=1024)
    ap.add_argument("--reclassify", metavar="JSON",
                    help="re-label mistakes in an already enriched review.json and rebuild the page (no engine)")
    args = ap.parse_args()

    if args.reclassify:
        with open(args.reclassify) as f:
            data = json.load(f)
        for g in data["games"]:
            me = chess.WHITE if g["myWhite"] else chess.BLACK
            for p in g["plies"]:
                if p.get("pz"):
                    p["pz"]["theme"], p["pz"]["text"], p["pz"]["tk"], p["pz"]["ta"] = classify(p, p["pz"], me)
        return write_outputs(data)

    engine = chess.engine.SimpleEngine.popen_uci(args.engine)
    engine.configure({"Threads": args.threads, "Hash": args.hash})
    try:
        if args.from_json:
            with open(args.from_json) as f:
                data = json.load(f)
        else:
            if not (args.pgn and args.username):
                ap.error("pgn and username are required unless --from-json is given")
            username = args.username.lower()
            games = []
            with open(args.pgn, encoding="utf-8") as f:
                while (g := chess.pgn.read_game(f)) is not None:
                    games.append(g)
            # chess.com PGN downloads are newest-first; sort oldest -> newest, then keep the most recent N
            games.sort(key=lambda g: (g.headers.get("UTCDate", g.headers.get("Date", "")),
                                      g.headers.get("UTCTime", g.headers.get("EndTime", ""))))
            games = games[-args.last:]
            out = []
            for n, game in enumerate(games, 1):
                res = analyze_game(game, username, engine, args.depth)
                if res:
                    out.append(res)
                print(f"analyzed {n}/{len(games)}", flush=True)
            data = {"user": args.username, "depth": args.depth, "games": out}
        enrich(data, engine, data.get("depth", args.depth))
    finally:
        engine.quit()
    return write_outputs(data)


def piece_images():
    """Cburnett piece set (CC BY-SA 3.0, Colin M.L. Burnett) as shipped with python-chess, as data URIs."""
    import base64
    import chess.svg
    out = {}
    for sym, g in chess.svg.PIECES.items():
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45">{g}</svg>'
        out[sym] = "data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode()
    return out


def write_outputs(data):
    with open(os.path.join(HERE, "review.json"), "w") as f:
        json.dump(data, f)
    import build                      # the page itself is assembled from ui/ by build.py
    build.main()


if __name__ == "__main__":
    sys.exit(main())
