#!/usr/bin/env python3
"""Prepare (and optionally publish) a MultiP-awn release in the public releases repo.

    python release.py             # writes dist/latest.yml and dist/latest-mac.yml for the version in version.py
    python release.py --publish   # ... and creates the GitHub release with the installers + the two yml files

Needs dist/MultiP-awn-Setup-<v>.exe (built on Windows) and dist/MultiP-awn-<v>.dmg (built on macOS); the Linux
AppImages (MultiP-awn-<v>-x86_64.AppImage / -aarch64.AppImage) are included when present. The notes come from
the "## MultiP-awn <v>" section of RELEASE_NOTES.md. The in-app updater reads latest.yml / latest-mac.yml (see updater.py).
"""
import base64
import datetime
import hashlib
import os
import re
import subprocess
import sys

import updater
from version import __version__ as V

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(HERE, "dist")
REPO = updater.REPO


def notes(version):
    text = open(os.path.join(HERE, "RELEASE_NOTES.md"), encoding="utf-8").read()
    m = re.search(r"^## MultiP-awn " + re.escape(version) + r"\s*\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    if not m:
        sys.exit(f"RELEASE_NOTES.md has no '## MultiP-awn {version}' section")
    body = m.group(1).strip()
    points = [ln for ln in body.splitlines() if ln.strip().startswith("-")]
    if not 1 <= len(points) <= 3:
        sys.exit(f"The notes for {version} must have 1 to 3 points (they appear in the update box); they have {len(points)}.")
    return body


def feed(path, version, body):
    h = hashlib.sha512()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return {"version": version, "releaseDate": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "path": os.path.basename(path), "sha512": base64.b64encode(h.digest()).decode(), "size": os.path.getsize(path), "releaseNotes": body}


def main():
    body = notes(V)
    assets = []
    # Windows and macOS are required; the Linux AppImages (one per CPU) are added when they have been built
    builds = [(f"MultiP-awn-Setup-{V}.exe", "latest.yml", True), (f"MultiP-awn-{V}.dmg", "latest-mac.yml", True),
              (f"MultiP-awn-{V}-x86_64.AppImage", "latest-linux.yml", False), (f"MultiP-awn-{V}-aarch64.AppImage", "latest-linux-arm64.yml", False)]
    for name, yml, required in builds:
        p = os.path.join(DIST, name)
        if not os.path.isfile(p):
            if required:
                sys.exit(f"missing {p}")
            print("skipping (not built):", name)
            continue
        y = os.path.join(DIST, yml)
        open(y, "w").write(updater.dump_yaml(feed(p, V, body)))
        assets += [p, y]
        print("wrote", y)
    if "--publish" in sys.argv:
        cmd = ["gh", "release", "create", f"v{V}", "--repo", REPO, "--title", f"MultiP-awn {V}", "--notes", body, "--latest"] + assets
        print(" ".join(cmd[:8]), "... +", len(assets), "files")
        subprocess.check_call(cmd)


if __name__ == "__main__":
    main()
