"""Test server for the end-to-end tests (Playwright starts it, see playwright.config.js).

1. Builds the desktop page and the phone page into e2e/.out/ (review.html in the repo is left alone).
2. Copies e2e/fixture/userdata to a fresh temp folder, so every run starts from the same games and settings.
3. Runs trainer.py on the given port, offline, with the fake engine (random legal moves): never a real Stockfish.
"""
import os
import shutil
import stat
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

import build  # noqa: E402


def main():
    port = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--port=")), "8790")
    out = os.path.join(HERE, ".out")
    os.makedirs(out, exist_ok=True)
    build.main(out=os.path.join(out, "desktop.html"))
    build.main(out=os.path.join(out, "phone.html"), phone_ui=True)

    tmp = tempfile.mkdtemp(prefix="mc-e2e-")             # no spaces: the engine wrapper's path goes on a shebang-free exec line
    data = os.path.join(tmp, "data")
    shutil.copytree(os.path.join(HERE, "fixture", "userdata"), data)
    engine = os.path.join(tmp, "fakefish")
    with open(engine, "w") as f:
        f.write(f'#!/bin/sh\nexec "{sys.executable}" "{os.path.join(ROOT, "build_app", "fake_engine.py")}" "$@"\n')
    os.chmod(engine, os.stat(engine).st_mode | stat.S_IEXEC)

    print(f"e2e server: data {data}", flush=True)
    args = [sys.executable, os.path.join(ROOT, "trainer.py"), "--port", port, "--no-browser", "--offline", "--data", data, "--engine", engine]
    os.execv(sys.executable, args)                       # the test runner stops this process: it must be trainer.py itself


if __name__ == "__main__":
    main()
