#!/usr/bin/env python3
"""Tests for engine-layer improvements in trainer and analyze_games."""
import os
import shutil
import threading
import time
import unittest

import chess
import chess.engine

import analyze_games as AG
import trainer

STOCKFISH = (
    os.path.expanduser("~/stockfish/stockfish-macos-universal")
    if os.path.isfile(os.path.expanduser("~/stockfish/stockfish-macos-universal"))
    else shutil.which("stockfish")
)


class TestEngineLayer(unittest.TestCase):
    def test_engine_threads(self):
        table = {1: 1, 2: 1, 3: 2, 4: 3, 5: 3, 8: 6, 12: 8, 16: 8}
        for cores, expected in table.items():
            self.assertEqual(trainer.engine_threads(cores), expected, f"cores={cores}")

    def test_prune_jobs(self):
        trainer.JOBS.clear()
        for jid, done in [("j1", True), ("j2", False), ("j3", True), ("j4", True), ("j5", False), ("j6", True)]:
            trainer.JOBS[jid] = {"id": jid, "done": done}

        trainer.prune_jobs(keep=4)
        # Oldest finished (j1, j3) deleted; unfinished j2, j5 and newer finished j4, j6 kept
        self.assertNotIn("j1", trainer.JOBS)
        self.assertIn("j2", trainer.JOBS)
        self.assertNotIn("j3", trainer.JOBS)
        self.assertIn("j4", trainer.JOBS)
        self.assertIn("j5", trainer.JOBS)
        self.assertIn("j6", trainer.JOBS)
        self.assertEqual(len(trainer.JOBS), 4)

        # Unfinished jobs are never pruned even if count exceeds keep
        trainer.JOBS.clear()
        for i in range(15):
            trainer.JOBS[f"u{i}"] = {"id": f"u{i}", "done": False}
        trainer.prune_jobs(keep=12)
        self.assertEqual(len(trainer.JOBS), 15)

    def test_enrich_check_and_abort(self):
        class FakeEngine:
            def __init__(self):
                self.calls = []

            def analyse(self, board, limit, multipv=1):
                self.calls.append((board.fen(), multipv))
                score = chess.engine.PovScore(chess.engine.Cp(200), chess.WHITE)
                legal = list(board.legal_moves)
                info = {"score": score, "pv": [legal[0]] if legal else []}
                return [info] if multipv > 1 else info

        fake_engine = FakeEngine()
        b2 = chess.Board()
        b2.push_san("e4")
        b2.push_san("e5")
        ply1 = {"fen": chess.STARTING_FEN, "uci": "e2e4", "san": "e4", "best": "d2d4", "bestSan": "d4",
                "loss": AG.PUZZLE_MIN_LOSS + 50, "mine": True, "clk": 100}
        ply2 = {"fen": b2.fen(), "uci": "g1f3", "san": "Nf3", "best": "f2f4", "bestSan": "f4",
                "loss": AG.PUZZLE_MIN_LOSS + 10, "mine": True, "clk": 100}
        data = {"games": [{"myWhite": True, "plies": [ply1, ply2]}]}

        calls = []

        def check():
            calls.append(len(calls) + 1)
            if len(calls) == 2:
                raise trainer.JobCancelled()

        with self.assertRaises(trainer.JobCancelled):
            AG.enrich(data, fake_engine, depth=12, check=check)

        self.assertEqual(calls, [1, 2])
        self.assertIn("pz", ply1)
        self.assertNotIn("pz", ply2)
        self.assertNotIn("_after", ply1)
        self.assertNotIn("_after", ply2)

    def test_shared_waiting_counter(self):
        class StubEngine:
            def __init__(self, should_fail=False):
                self.id = {}
                self.should_fail = should_fail

            def analyse(self, *a, **k):
                if self.should_fail:
                    raise chess.engine.EngineError("test engine failure")
                return {"depth": 1}

        # Normal call: _waiting returns to 0
        stub = StubEngine(should_fail=False)
        shared = trainer._Shared(stub)
        self.assertEqual(shared._waiting, 0)
        self.assertEqual(shared.analyse(), {"depth": 1})
        self.assertEqual(shared._waiting, 0)

        # Failing call: _waiting returns to 0 even when locked raises RuntimeError
        failing_stub = StubEngine(should_fail=True)
        shared_fail = trainer._Shared(failing_stub)
        self.assertEqual(shared_fail._waiting, 0)
        with self.assertRaises(RuntimeError):
            shared_fail.analyse()
        self.assertEqual(shared_fail._waiting, 0)

    @unittest.skipUnless(STOCKFISH, "Stockfish binary required")
    def test_review_queue_no_overlap(self):
        active = 0
        max_active = 0
        lock = threading.Lock()
        errors = []

        def worker():
            nonlocal active, max_active
            with trainer.REVIEW_QUEUE:
                with lock:
                    active += 1
                    if active > max_active:
                        max_active = active
                if active > 1:
                    errors.append(f"Overlap detected: active={active}")
                time.sleep(0.05)
                with lock:
                    active -= 1

        threads = [threading.Thread(target=worker) for _ in range(3)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()

        self.assertEqual(errors, [])
        self.assertEqual(max_active, 1)


if __name__ == "__main__":
    unittest.main()
