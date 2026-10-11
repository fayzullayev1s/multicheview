"""Position-based chess opening-book detection using TSV opening databases."""
import io
from pathlib import Path
import re
import sys
import threading

import chess
import chess.pgn

OPENINGS_DIR = Path(__file__).parent / "openings"

_lock = threading.Lock()
_loaded = False
_book = set()
_names = {}
_stats = {"lines": 0, "bad": 0, "positions": 0}


def _play_pgn(pgn_str):
    board = chess.Board()
    epds = []
    try:
        for token in pgn_str.split():
            if "." in token:
                token = token.split(".")[-1]
                if not token:
                    continue
            if token in ("*", "1-0", "0-1", "1/2-1/2"):
                continue
            move = board.parse_san(token)
            board.push(move)
            epds.append(board.epd())
        if not epds:
            return None
        return epds
    except Exception:
        try:
            game = chess.pgn.read_game(io.StringIO(pgn_str))
            if not game:
                return None
            board = game.board()
            epds = []
            for move in game.mainline_moves():
                board.push(move)
                epds.append(board.epd())
            return epds if epds else None
        except Exception:
            return None


def _load(as_script=False):
    global _loaded
    _book.clear()
    _names.clear()
    total_lines = 0
    bad_lines = 0

    if OPENINGS_DIR.exists():
        for path in sorted(OPENINGS_DIR.glob("*.tsv")):
            try:
                with open(path, encoding="utf-8") as f:
                    for raw in f:
                        line = raw.strip()
                        if not line:
                            continue
                        parts = raw.rstrip("\r\n").split("\t")
                        if parts[0].strip().lower() == "eco":
                            continue
                        if len(parts) < 3:
                            bad_lines += 1
                            continue
                        eco, name, pgn = parts[0].strip(), parts[1].strip(), parts[2].strip()
                        epds = _play_pgn(pgn)
                        if not epds:
                            bad_lines += 1
                            continue
                        total_lines += 1
                        for epd in epds:
                            _book.add(epd)
                        end_epd = epds[-1]
                        if end_epd not in _names or len(name) < len(_names[end_epd][1]):
                            _names[end_epd] = (eco, name)
            except OSError:
                pass

    _stats["lines"] = total_lines
    _stats["bad"] = bad_lines
    _stats["positions"] = len(_book)
    _loaded = True

    if as_script and bad_lines > 0:
        sys.stderr.write(f"skipped {bad_lines} bad lines\n")


def _ensure_loaded():
    if not _loaded:
        with _lock:
            if not _loaded:
                _load(as_script=False)


def reload():
    with _lock:
        _load(as_script=False)


def book_plies(ucis, start_fen=None, explorer=False):
    _ensure_loaded()
    board = chess.Board(start_fen) if start_fen else chess.Board()
    count = 0
    moves = []
    for uci in ucis:
        try:
            move = chess.Move.from_uci(uci)
        except ValueError:
            break
        if move not in board.legal_moves:
            break
        board.push(move)
        moves.append(move)
        if board.epd() in _book:
            count += 1
        else:
            break

    if not explorer:
        return count

    import explorer as lichess_explorer

    local_count = count
    idx = local_count
    while idx < len(ucis) and count < 40:
        if idx >= len(moves):
            try:
                move = chess.Move.from_uci(ucis[idx])
            except ValueError:
                break
            if move not in board.legal_moves:
                break
            board.push(move)
            moves.append(move)

        if lichess_explorer.is_book(board):
            count += 1
            idx += 1
        else:
            break

    return max(local_count, count)


def opening_of(ucis, start_fen=None):
    _ensure_loaded()
    board = chess.Board(start_fen) if start_fen else chess.Board()
    deepest = None
    for uci in ucis:
        try:
            move = chess.Move.from_uci(uci)
        except ValueError:
            break
        if move not in board.legal_moves:
            break
        board.push(move)
        epd = board.epd()
        if epd not in _book:
            break
        if epd in _names:
            deepest = _names[epd]
    return deepest


if __name__ == "__main__":
    _load(as_script=True)
    print(f"loaded {_stats['lines']} lines ({_stats['bad']} bad), {_stats['positions']} book positions")

    # self-test
    test_ucis = ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5"]
    p = book_plies(test_ucis)
    op = opening_of(test_ucis)
    assert p == 5, f"Expected 5 book plies for 1.e4 e5 2.Nf3 Nc6 3.Bb5, got {p}"

    rand_ucis = ["a2a4", "h7h5", "a1a3"]
    p_rand = book_plies(rand_ucis)
    assert p_rand <= 1, f"Expected <= 1 book plies for 1.a4 h5 2.Ra3, got {p_rand}"

    print("self-test: ok")
