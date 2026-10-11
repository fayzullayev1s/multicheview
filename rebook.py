#!/usr/bin/env python3
"""Recompute book plies and opening names for all stored game reviews."""
import json
import os
import sys

import chesscom
import openings


def rebook_all(data_dir, explorer=True, progress_cb=None):
    rev_dir = os.path.join(data_dir, "reviews")
    if not os.path.isdir(rev_dir):
        if not progress_cb:
            print(f"Directory not found: {rev_dir}", file=sys.stderr)
        return {"done": 0, "total": 0, "changed": 0}

    index_path = os.path.join(rev_dir, "index.json")
    idx = None
    if os.path.exists(index_path):
        try:
            with open(index_path, encoding="utf-8") as f:
                idx = json.load(f)
        except Exception:
            idx = None

    files = [f for f in sorted(os.listdir(rev_dir)) if f.endswith(".json") and f != "index.json"]
    total = len(files)
    done = 0
    changed = 0
    if progress_cb:
        progress_cb(done, total, changed)

    for fname in files:
        gid = fname[:-5]
        rpath = os.path.join(rev_dir, fname)
        try:
            with open(rpath, encoding="utf-8") as f:
                data = json.load(f)
        except Exception as e:
            if not progress_cb:
                print(f"Skipping {fname}: {e}", file=sys.stderr)
            done += 1
            if progress_cb:
                progress_cb(done, total, changed)
            continue

        plies = data.get("plies") or []
        ucis = [p["uci"] for p in plies if isinstance(p, dict) and p.get("uci")]
        new_book = openings.book_plies(ucis, explorer=explorer)
        op = openings.opening_of(ucis)

        meta = data.get("meta")
        if meta is None:
            meta = chesscom.summary_from_review(gid, data)
            data["meta"] = meta

        old_book = meta.get("bookPlies", 0)
        new_book = max(new_book, old_book)          # chess.com's own ECOUrl depth stays a floor
        was_changed = (new_book != old_book)
        meta["bookPlies"] = new_book
        data["bookPlies"] = new_book
        if not meta.get("opening") and op:
            meta["opening"] = op[1]
            was_changed = True
        if not meta.get("eco") and op:
            meta["eco"] = op[0]
            was_changed = True

        if was_changed:
            changed += 1

        tmp = rpath + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f)
        os.replace(tmp, rpath)

        if idx is not None and gid in idx:
            entry = idx[gid]
            if isinstance(entry, dict):
                if "summary" in entry and isinstance(entry["summary"], dict):
                    entry["summary"]["bookPlies"] = new_book
                    if not entry["summary"].get("opening") and op:
                        entry["summary"]["opening"] = op[1]
                    if not entry["summary"].get("eco") and op:
                        entry["summary"]["eco"] = op[0]
                if "bookPlies" in entry:
                    entry["bookPlies"] = new_book
                if "opening" in entry and not entry.get("opening") and op:
                    entry["opening"] = op[1]
                if "eco" in entry and not entry.get("eco") and op:
                    entry["eco"] = op[0]

        done += 1
        if progress_cb:
            progress_cb(done, total, changed)
        else:
            print(f"{gid}: {old_book} -> {new_book}")

    if idx is not None:
        tmp = index_path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(idx, f)
        os.replace(tmp, index_path)

    return {"done": done, "total": total, "changed": changed}


def rebook(data_dir, explorer=True):
    return rebook_all(data_dir, explorer=explorer)


def main():
    data_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "data")
    rebook(data_dir)


if __name__ == "__main__":
    main()
