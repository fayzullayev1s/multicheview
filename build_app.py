#!/usr/bin/env python3
"""Package MultiCheview as a desktop app with PyInstaller (run on the target OS).

    python build_app.py --engine /path/to/stockfish[.exe]

macOS   -> dist/MultiCheview.app   (then ./make_dmg.sh)
Windows -> dist/MultiCheview/      (then Inno Setup: installer.iss)
The Stockfish binary you pass is copied into the app, so users install nothing else.
"""
import argparse
import os
import shutil
import subprocess
import sys

from version import __version__

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", required=True, help="Stockfish executable to bundle")
    ap.add_argument("--icon", default=None, help=".icns (macOS) or .ico (Windows)")
    args = ap.parse_args()
    if not os.path.isfile(args.engine):
        sys.exit("Stockfish not found: " + args.engine)
    if not os.path.isfile(os.path.join(HERE, "pieces", "merida", "wK.svg")):
        sys.exit("pieces/ is missing: run ./fetch_assets.sh (or use a source archive that includes pieces/)")

    subprocess.check_call([sys.executable, os.path.join(HERE, "build.py")])        # fresh review.html
    sep = ";" if sys.platform.startswith("win") else ":"
    eng_dir = os.path.join(HERE, "build_app", "engine")
    shutil.rmtree(eng_dir, ignore_errors=True)
    os.makedirs(eng_dir)
    exe = "stockfish.exe" if sys.platform.startswith("win") else "stockfish"
    shutil.copy2(args.engine, os.path.join(eng_dir, exe))
    os.chmod(os.path.join(eng_dir, exe), 0o755)

    cmd = [sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean", "--windowed", "--name", "MultiCheview",
           "--distpath", os.path.join(HERE, "dist"), "--workpath", os.path.join(HERE, "build_app", "work"),
           "--specpath", os.path.join(HERE, "build_app"),
           "--add-data", f"{os.path.join(HERE, 'review.html')}{sep}.",
           "--add-data", f"{os.path.join(HERE, 'backgrounds')}{sep}backgrounds",
           "--add-data", f"{os.path.join(HERE, 'openings')}{sep}openings",
           "--add-data", f"{os.path.join(HERE, 'i18n')}{sep}i18n",
           "--add-data", f"{os.path.join(HERE, 'pieces')}{sep}pieces",
           *[x for code in ("EN", "UZ", "RU") for x in ("--add-data", f"{os.path.join(HERE, 'docs', f'MultiCheview-Piece-Set-Guide-{code}.pdf')}{sep}guides")],
           "--add-data", f"{eng_dir}{sep}engine",
           "--collect-submodules", "webview",
           "--hidden-import", "chess.engine", "--hidden-import", "chess.pgn", "--hidden-import", "chess.svg"]
    if sys.platform == "darwin":
        cmd += ["--osx-bundle-identifier", "com.multicheview.desktop"]
    if args.icon:
        cmd += ["--icon", os.path.abspath(args.icon)]
    cmd.append(os.path.join(HERE, "app.py"))
    print(" ".join(cmd))
    subprocess.check_call(cmd, cwd=HERE)
    if sys.platform == "darwin":
        stamp_mac_version(os.path.join(HERE, "dist", "MultiCheview.app"))


def stamp_mac_version(app):
    """PyInstaller leaves the bundle at version 0.0.0 (Finder / Get Info); write the real one and re-sign (ad hoc), since editing breaks the signature."""
    plist = os.path.join(app, "Contents", "Info.plist")
    for key in ("CFBundleShortVersionString", "CFBundleVersion"):
        subprocess.check_call(["plutil", "-replace", key, "-string", __version__, plist])
    subprocess.check_call(["codesign", "--force", "--deep", "--sign", "-", app])


if __name__ == "__main__":
    main()
