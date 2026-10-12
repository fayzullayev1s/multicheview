"""Multichess desktop launcher: starts the local server and shows it in a native window.

If the system web view is missing it falls back to the default browser (then the app keeps running until it is killed).
"""
import os
import socket
import sys
import threading
import time
import webbrowser

import trainer


def free_port(preferred=8770):
    for port in (preferred, 0):
        s = socket.socket()
        try:
            s.bind(("127.0.0.1", port))
            return s.getsockname()[1]
        except OSError:
            continue
        finally:
            s.close()
    raise RuntimeError("no free port")


def open_in_browser(url):
    """Open the app page. On Linux the generic openers (gio / xdg-open) may hand a web address to a text editor when no
    default browser is set, so start a known browser directly: Chromium-family ones as a plain app window, then Firefox."""
    if sys.platform.startswith("linux"):
        import shutil
        import subprocess
        env = dict(os.environ)                       # the bundled libraries must not leak into the browser we start
        if "LD_LIBRARY_PATH_ORIG" in env:
            env["LD_LIBRARY_PATH"] = env["LD_LIBRARY_PATH_ORIG"]
        else:
            env.pop("LD_LIBRARY_PATH", None)
        for exe, app_flag in (("google-chrome", True), ("google-chrome-stable", True), ("chromium", True), ("chromium-browser", True),
                              ("brave-browser", True), ("microsoft-edge", True), ("firefox", False), ("epiphany", False)):
            path = shutil.which(exe)
            if path:
                try:
                    subprocess.Popen([path, "--app=" + url] if app_flag else [path, url], start_new_session=True, env=env,
                                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    return
                except OSError:
                    continue
    webbrowser.open(url)


def wait_for_browser_page(silence=600, first=120):
    """Without a native window there is nothing to close, so end the app once the browser page has been gone for a while
    (the page pings /api/alive every few seconds; background tabs are throttled, hence the generous silence)."""
    started = time.time()
    while True:
        time.sleep(2)
        last = trainer.ALIVE["t"]
        if (last and time.time() - last > silence) or (not last and time.time() - started > first):
            return


def main():
    port = free_port()
    server = trainer.serve(port, os.path.join(trainer.APPDIR, "data"))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{port}/"
    try:
        import webview
        webview.create_window("Multichess", url, width=1360, height=880, min_size=(960, 640))
        webview.start(private_mode=False, storage_path=os.path.join(trainer.APPDIR, "webview"))      # keep the page's settings between runs
    except Exception as e:                       # no web view runtime on this machine: use the browser
        print("Native window unavailable (%s); opening the browser instead." % e, file=sys.stderr)
        open_in_browser(url)
        wait_for_browser_page()
    finally:
        server.shutdown()
        trainer.shutdown_engine()


if __name__ == "__main__":
    main()
