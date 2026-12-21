#!/usr/bin/env python3
"""Prepare (and optionally publish) a MultiCheview release.

    python release.py             # writes dist/latest.yml and dist/latest-mac.yml for the version in version.py
    python release.py --publish   # ... and creates the GitHub release with the installers + the two yml files

Needs dist/MultiCheview-Setup-<v>.exe (built on Windows) and dist/MultiCheview-<v>.dmg (built on macOS); the Linux
AppImages (MultiCheview-<v>-x86_64.AppImage / -aarch64.AppImage) are included when present. Needs also the two phone builds,
dist/android/MultiCheview-<v>-android-arm64.apk and -arm32.apk: without their feed files no phone hears of the release. The notes come from
the "## MultiCheview <v>" section of RELEASE_NOTES.md. The in-app updater reads latest.yml / latest-mac.yml (see updater.py).
"""
import base64
import datetime
import glob
import hashlib
import os
import re
import shutil
import subprocess
import sys
import urllib.error

import updater
from version import __version__ as V

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(HERE, "dist")
REPO = updater.REPO


def notes(version):
    text = open(os.path.join(HERE, "RELEASE_NOTES.md"), encoding="utf-8").read()
    m = re.search(r"^## MultiCheview " + re.escape(version) + r"\s*\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    if not m:
        sys.exit(f"RELEASE_NOTES.md has no '## MultiCheview {version}' section")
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


ANDROID_ID = "app.multichess.android"                                                  # see android/app/build.gradle.kts
ANDROID_CERT = "45e881c6193bb72d05e8a08139488e9186f2fa3dc6ec08539b9a679806fbafcf"      # the key of every published APK


def check_apk(path, yml):
    """Stop a release whose APK the phones would refuse or that is a test build. Returns its versionCode."""
    tools = sorted(glob.glob(os.path.expanduser("~/Library/Android/sdk/build-tools/*/")), key=lambda p: updater.vtuple(os.path.basename(p[:-1])))
    if not tools:
        sys.exit("Android build-tools are missing: the APKs can't be checked")
    env = dict(os.environ)
    env.setdefault("JAVA_HOME", "/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home")
    run = lambda *a: subprocess.run([tools[-1] + a[0], *a[1:]], check=True, capture_output=True, text=True, env=env).stdout
    m = re.search(r"package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'", run("aapt2", "dump", "badging", path))
    if not m or m.group(1) != ANDROID_ID or m.group(3) != V:
        sys.exit(f"{path}: expected {ANDROID_ID} {V}, found {m and m.groups()}")
    if re.search(r"usesCleartextTraffic\(0x[0-9a-f]+\)=true", run("aapt2", "dump", "xmltree", "--file", "AndroidManifest.xml", path)):
        sys.exit(f"{path} is a test build (it looks for updates at a test address)")
    if ANDROID_CERT not in run("apksigner", "verify", "--print-certs", path):
        sys.exit(f"{path} is signed with another key: phones would refuse it")
    code = int(m.group(2))
    try:
        with updater._get(updater.FEED_BASE + yml) as r:
            last = int(updater.parse_yaml(r.read().decode()).get("versionCode", 0))
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
        last = 3                                             # 0.3.0, the last release without a phone feed
    if code < last or (code == last and "--publish" in sys.argv):
        sys.exit(f"{path}: versionCode {code} must be above {last} (android/app/build.gradle.kts)")
    return code


def main():
    body = notes(V)
    assets = []
    # Windows and macOS are required; the Linux AppImages (one per CPU) are added when they have been built
    builds = [(f"MultiCheview-Setup-{V}.exe", "latest.yml", True), (f"MultiCheview-{V}.dmg", "latest-mac.yml", True),
              (f"MultiCheview-{V}-x86_64.AppImage", "latest-linux.yml", False), (f"MultiCheview-{V}-aarch64.AppImage", "latest-linux-arm64.yml", False)]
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
    for cpu in ("arm64", "arm32"):
        p, yml = os.path.join(DIST, "android", f"MultiCheview-{V}-android-{cpu}.apk"), f"latest-android-{cpu}.yml"
        if not os.path.isfile(p):
            sys.exit(f"missing {p}")
        # Phones on 0.3 only accept a file named MultiPawn-<v>-android-<cpu>.apk: the feed names a copy under that name.
        code = check_apk(p, yml)
        old = os.path.join(DIST, "android", "compat", f"MultiPawn-{V}-android-{cpu}.apk")
        os.makedirs(os.path.dirname(old), exist_ok=True)
        shutil.copyfile(p, old)
        y = os.path.join(DIST, yml)
        open(y, "w").write(updater.dump_yaml({**feed(old, V, body), "versionCode": code}))
        assets += [p, old, y]
        print("wrote", y)
    if "--publish" in sys.argv:
        cmd = ["gh", "release", "create", f"v{V}", "--repo", REPO, "--title", f"MultiCheview {V}", "--notes", body, "--latest"] + assets
        print(" ".join(cmd[:8]), "... +", len(assets), "files")
        subprocess.check_call(cmd)


if __name__ == "__main__":
    main()
