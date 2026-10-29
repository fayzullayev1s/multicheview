#!/usr/bin/env python3
"""Copy everything the Android app ships into the Android project (run before a Gradle build):

  app/src/main/assets/review.html      the page, built with the phone's backend inside (build.py --mobile)
  app/src/main/assets/pieces/...       the bundled piece sets
  app/src/main/assets/backgrounds/...  the photos and their thumbnails
  app/src/main/assets/openings.json    the opening book, already played through (positions as short hashes)
  app/src/main/assets/assets.json      what is bundled (sets with their versions, photo names)
  app/src/main/jniLibs/<abi>/libstockfish.so   Stockfish for 64-bit and 32-bit ARM phones

usage: ~/stockfish/venv/bin/python android/sync.py
"""
import hashlib
import json
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

import chess  # noqa: E402

import build  # noqa: E402

ASSETS = os.path.join(HERE, "app", "src", "main", "assets")
JNI = os.path.join(HERE, "app", "src", "main", "jniLibs")
STOCKFISH = {
    "arm64-v8a": os.path.expanduser("~/stockfish-android/arm64-universal/stockfish/stockfish-android-arm64-universal"),
    "armeabi-v7a": os.path.expanduser("~/stockfish-android/armv7-neon/stockfish/stockfish-android-armv7-neon"),
}
PIECE_NAMES = [c + p for c in "wb" for p in "KQRBNP"]


def fnv1a(s):
    """Same hash as mobile/openings.js: FNV-1a 32-bit, written in base 36."""
    h = 0x811C9DC5
    for ch in s.encode("ascii"):
        h ^= ch
        h = (h * 0x01000193) & 0xFFFFFFFF
    digits, out = "0123456789abcdefghijklmnopqrstuvwxyz", ""
    while True:
        h, r = divmod(h, 36)
        out = digits[r] + out
        if not h:
            return out


def openings_json():
    """Every position of every book line (python-chess EPD = rules.js key()), and the shortest name per final position."""
    import openings
    openings.reload()
    book, names, longest = set(), {}, 0
    for epd in openings._book:
        book.add(fnv1a(epd))
    for epd, (eco, name) in openings._names.items():
        names[fnv1a(epd)] = [eco, name]
    for path in sorted(os.listdir(os.path.join(ROOT, "openings"))):
        if path.endswith(".tsv"):
            for line in open(os.path.join(ROOT, "openings", path), encoding="utf-8"):
                parts = line.rstrip("\n").split("\t")
                if len(parts) >= 3 and parts[0] != "eco":
                    longest = max(longest, len([t for t in parts[2].split() if not re.match(r"^\d+\.", t)]))
    assert len(book) == len(openings._book), "hash collision in the opening book"
    return {"book": sorted(book), "names": names, "maxPlies": longest}


def set_ext(path):
    files = set(os.listdir(path))
    for ext in ("svg", "png"):
        if all(n + "." + ext in files for n in PIECE_NAMES):
            return ext
    return None


def copy_pieces():
    src, dst = os.path.join(ROOT, "pieces"), os.path.join(ASSETS, "pieces")
    shutil.rmtree(dst, ignore_errors=True)
    ext, ver = {}, {}
    for entry in sorted(os.listdir(src)):
        p = os.path.join(src, entry)
        if not (os.path.isdir(p) and re.fullmatch(r"[a-z0-9-]+", entry)):
            continue
        e = set_ext(p)
        if not e:
            continue
        os.makedirs(os.path.join(dst, entry))
        h = hashlib.sha1()
        for n in PIECE_NAMES:
            data = open(os.path.join(p, n + "." + e), "rb").read()
            h.update(data)
            open(os.path.join(dst, entry, n + "." + e), "wb").write(data)
        ext[entry], ver[entry] = e, int(h.hexdigest()[:8], 16)        # changes only when the images change
    return {"sets": sorted(ext), "ext": ext, "ver": ver}


def copy_backgrounds():
    src, dst = os.path.join(ROOT, "backgrounds"), os.path.join(ASSETS, "backgrounds")
    shutil.rmtree(dst, ignore_errors=True)
    os.makedirs(dst)
    scenes = set()
    for entry in sorted(os.listdir(src)):
        stem, ext = os.path.splitext(entry)
        if ext not in (".jpg", ".svg") or not re.fullmatch(r"[a-z0-9-]+", stem):
            continue
        shutil.copyfile(os.path.join(src, entry), os.path.join(dst, entry))
        if not stem.endswith("-t"):
            scenes.add(stem)
    return sorted(scenes)


def copy_engines():
    for abi, exe in STOCKFISH.items():
        if not os.path.isfile(exe):
            sys.exit(f"Stockfish for {abi} is missing: {exe}")
        os.makedirs(os.path.join(JNI, abi), exist_ok=True)
        out = os.path.join(JNI, abi, "libstockfish.so")
        if not os.path.exists(out) or os.path.getsize(out) != os.path.getsize(exe) or os.path.getmtime(out) < os.path.getmtime(exe):
            shutil.copyfile(exe, out)


def main():
    os.makedirs(ASSETS, exist_ok=True)
    build.main(mobile=True, out=os.path.join(ASSETS, "review.html"))
    pieces = copy_pieces()
    scenes = copy_backgrounds()
    with open(os.path.join(ASSETS, "openings.json"), "w") as f:
        ob = openings_json()
        json.dump(ob, f, separators=(",", ":"), ensure_ascii=False)
    with open(os.path.join(ASSETS, "assets.json"), "w") as f:
        json.dump({"pieces": pieces, "scenes": scenes}, f, separators=(",", ":"))
    copy_engines()
    print(f"synced: {len(pieces['sets'])} piece sets, {len(scenes)} photos, {len(ob['book'])} book positions "
          f"(longest line {ob['maxPlies']} plies), Stockfish for {', '.join(STOCKFISH)}")


if __name__ == "__main__":
    main()
