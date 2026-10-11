"""Tests for Lichess masters opening explorer integration."""
import os
import shutil
import tempfile
import time
import urllib.error
import urllib.request

import chess
import explorer
import openings


def test_explorer_integration():
    tmp_dir = tempfile.mkdtemp()
    openings._ensure_loaded()
    orig_book = set(openings._book)
    try:
        explorer.configure(enabled=True, cache_dir=tmp_dir, token="test_token")
        explorer.blocked_until = 0.0
        explorer.last_error = None

        # Build boards for test positions:
        # 1.e4 e5 2.Nf3 Nc6 3.Bb5 (local book = 5 plies)
        # 3...a6 (ply 6) -> 5000 games
        # 4.Ba4 (ply 7) -> 3 games
        # 4...Nf6 (ply 8) -> unknown (None)
        b = chess.Board()
        moves_5 = ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5"]
        local_epds = set()
        for m in moves_5:
            b.push(chess.Move.from_uci(m))
            local_epds.add(b.epd())

        # Set local book prefix to end after 3.Bb5 (5 plies)
        openings._book = local_epds

        # Ply 6: a7a6
        b_a6 = b.copy()
        b_a6.push(chess.Move.from_uci("a7a6"))
        epd_a6 = b_a6.epd()

        # Ply 7: b5a4
        b_ba4 = b_a6.copy()
        b_ba4.push(chess.Move.from_uci("b5a4"))
        epd_ba4 = b_ba4.epd()

        # Ply 8: g8f6
        b_nf6 = b_ba4.copy()
        b_nf6.push(chess.Move.from_uci("g8f6"))
        epd_nf6 = b_nf6.epd()

        fetch_calls = []

        def fake_fetch(fen):
            fetch_calls.append(fen)
            cur_epd = explorer._epd(fen)
            if cur_epd == epd_a6:
                return {"white": 3000, "draws": 1000, "black": 1000}
            elif cur_epd == epd_ba4:
                return {"white": 2, "draws": 1, "black": 0}
            elif cur_epd == epd_nf6:
                return None
            return None

        # Monkeypatch explorer._fetch
        orig_fetch = explorer._fetch
        explorer._fetch = fake_fetch

        # 1. Check local book without explorer
        p_local = openings.book_plies(moves_5 + ["a7a6"], explorer=False)
        assert p_local == 5, f"Expected 5 local plies, got {p_local}"

        # 2. Book plies extends past local book while counts >= 10
        fetch_calls.clear()
        p_ext = openings.book_plies(moves_5 + ["a7a6"], explorer=True)
        assert p_ext == 6, f"Expected 6 plies with explorer, got {p_ext}"
        assert len(fetch_calls) == 1, f"Expected 1 fetch call, got {len(fetch_calls)}"

        # 3. Caching: second call does not call _fetch
        fetch_calls.clear()
        g = explorer.games(b_a6.fen())
        assert g == 5000, f"Expected 5000 games, got {g}"
        assert len(fetch_calls) == 0, f"Expected 0 fetch calls for cached position, got {len(fetch_calls)}"

        # Status check
        st = explorer.status()
        assert st["enabled"] is True
        assert st["blocked"] is False
        assert st["cached"] >= 1, f"Expected >= 1 cached position, got {st['cached']}"

        # 4. Stops on a low count (< 10)
        fetch_calls.clear()
        p_low = openings.book_plies(moves_5 + ["a7a6", "b5a4"], explorer=True)
        # ply 6 (a6) has 5000 >= 10, ply 7 (Ba4) has 3 < 10 -> stops at 6
        assert p_low == 6, f"Expected 6 plies (stopping on low count), got {p_low}"

        # 5. Stops on None (unknown position)
        p_seq = openings.book_plies(moves_5 + ["a7a6", "b5a4", "g8f6"], explorer=True)
        assert p_seq == 6, f"Expected 6 plies, got {p_seq}"

        moves_unknown = moves_5 + ["a7a6", "b5c6"]
        p_unknown = openings.book_plies(moves_unknown, explorer=True)
        assert p_unknown == 6, f"Expected 6 plies when next move returns None, got {p_unknown}"

        # 6. Blocked flag stops requests after a simulated 429
        explorer._fetch = orig_fetch
        orig_urlopen = urllib.request.urlopen

        def fake_urlopen_429(req, timeout=6):
            raise urllib.error.HTTPError(req.full_url, 429, "Too Many Requests", {}, None)

        urllib.request.urlopen = fake_urlopen_429
        res_429 = explorer._fetch("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")
        urllib.request.urlopen = orig_urlopen

        assert res_429 is None, "Expected None on 429"
        assert explorer.blocked_until > time.time() + 60, "Expected blocked_until to be about a minute in the future"
        assert explorer.last_error == "HTTP 429", f"Expected 'HTTP 429', got {explorer.last_error}"
        st_blocked = explorer.status()
        assert st_blocked["blocked"] is True, "Expected status['blocked'] to be True"

        # Verify that when blocked, games() does not call _fetch
        fetch_calls.clear()
        explorer._fetch = fake_fetch
        # Position not in cache:
        res_blocked = explorer.games("8/8/8/8/8/8/8/k6K w - - 0 1")
        assert res_blocked is None, "Expected None when blocked and not cached"
        assert len(fetch_calls) == 0, f"Expected 0 calls to _fetch while blocked, got {len(fetch_calls)}"

        # Verify cached position still returns when blocked
        res_cached = explorer.games(b_a6.fen())
        assert res_cached == 5000, f"Expected cached value 5000 while blocked, got {res_cached}"

        explorer._fetch = orig_fetch
    finally:
        openings._book = orig_book
        shutil.rmtree(tmp_dir, ignore_errors=True)

    print("test_explorer: ok")


if __name__ == "__main__":
    test_explorer_integration()
