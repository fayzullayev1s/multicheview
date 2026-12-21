"""MultiCheview desktop launcher: starts the local server and shows it in a native window.

If the system web view is missing it falls back to the default browser (then the app keeps running until it is killed).
"""
import os
import socket
import sys
import threading
import time
import webbrowser

import legacy
import updater

if sys.platform == "darwin" and updater.FROZEN and legacy.rename_mac_app(updater.app_bundle()):
    sys.exit(0)            # before trainer: importing it already takes over the old data folder

import trainer  # noqa: E402


def free_port(preferred=8770):
    """The page's settings belong to its address, port included, so a different port looks like lost settings. Right after a
    restart (every update) the old connections still linger on the port: SO_REUSEADDR takes it anyway, unless it is really in use."""
    for port in (preferred, 0):
        s = socket.socket()
        if sys.platform != "win32":                  # there it would mean "share the port with whoever has it", and lingering is no problem
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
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


class Page:
    """What the page may ask of its window (window.pywebview.api)."""
    _window = _press = _hwnd = None              # the underscore keeps pywebview from offering them to the page

    def drag(self):
        """The Mac window has no title bar: the page's empty top strip moves it, like a title bar would."""
        import AppKit
        from PyObjCTools import AppHelper

        def start():
            if self._press is not None and AppKit.NSEvent.pressedMouseButtons() & 1:       # still held down
                self._window.native.performWindowDragWithEvent_(self._press)
        AppHelper.callAfter(start)

    def _watch(self):
        """Remember the last press: the drag has to start from that very event, and the page's answer comes a moment later."""
        import AppKit

        def seen(event):
            self._press = event
            return event
        AppKit.NSEvent.addLocalMonitorForEventsMatchingMask_handler_(1 << 1, seen)      # left mouse down

    def zoom(self):
        from PyObjCTools import AppHelper
        AppHelper.callAfter(lambda: self._window.native.performZoom_(None))

    def look(self, dark):
        """Windows: the title bar takes the page's own colour, whatever theme Windows has (the colour itself needs Windows 11)."""
        if not self._hwnd:
            return
        import ctypes
        back, text = (0x19191B, 0xF4F4F5) if dark else (0xECECEE, 0x141416)            # --bg-2 and --text of ui/styles.css
        for key, value in ((20, int(bool(dark))), (35, swap_rgb(back)), (36, swap_rgb(text))):       # dark mode, caption colour, text colour
            ctypes.windll.dwmapi.DwmSetWindowAttribute(ctypes.c_void_p(self._hwnd), key, ctypes.byref(ctypes.c_int(value)), 4)


def swap_rgb(c):
    """0xRRGGBB -> the 0xBBGGRR that Windows wants."""
    return (c & 0xFF) << 16 | c & 0xFF00 | c >> 16


def fit_to_screen(window, page):
    """Windows: the window opens no larger than the free part of the screen, or its bottom would be under the taskbar (runs on
    the main thread, before the window shows). It is centred here too: Windows itself puts a window made this way anywhere."""
    from System.Drawing import Point, Size
    from System.Windows.Forms import FormStartPosition, Screen
    form = window.native
    area, gap = Screen.FromControl(form).WorkingArea, 24
    size = Size(min(form.Width, area.Width - gap), min(form.Height, area.Height - gap))
    form.MinimumSize = Size(min(form.MinimumSize.Width, size.Width), min(form.MinimumSize.Height, size.Height))
    form.Size = size
    form.StartPosition = FormStartPosition.Manual
    form.Location = Point(area.X + (area.Width - size.Width) // 2, area.Y + (area.Height - size.Height) // 2)
    page._hwnd = form.Handle.ToInt64()
    page.look(True)                                                   # until the page says which theme it has


def blend_title_bar(window):
    """macOS: the page fills the whole window and the three buttons stand in its rail (runs on the main thread, before the
    window shows). The system puts the buttons back at every resize, so they are moved again each time."""
    import AppKit
    import Foundation
    from PyObjCTools import AppHelper
    win = window.native
    win.setStyleMask_(win.styleMask() | (1 << 15))                    # NSWindowStyleMaskFullSizeContentView
    win.setTitlebarAppearsTransparent_(True)
    win.setTitleVisibility_(1)                                        # NSWindowTitleHidden
    win.contentView().superview().subviews().lastObject().setBackgroundColor_(AppKit.NSColor.clearColor())      # pywebview paints the bar
    buttons = [win.standardWindowButton_(k) for k in (0, 1, 2)]       # close, minimise, zoom

    def place(_=None):
        if win.styleMask() & (1 << 14):                               # full screen: the system shows its own bar
            return
        bar = buttons[0].superview().superview()
        size, step = buttons[0].frame().size, buttons[1].frame().origin.x - buttons[0].frame().origin.x
        frame = bar.frame()
        frame.size.height = size.height + 22
        frame.origin.y = win.frame().size.height - frame.size.height
        bar.setFrame_(frame)
        for i, b in enumerate(buttons):
            b.setFrameOrigin_(Foundation.NSMakePoint(11 + i * step, (frame.size.height - size.height) / 2 - 4))

    def keep(_=None):
        place()
        AppHelper.callAfter(place)                                    # and once more after the system's own layout

    keep()
    AppHelper.callLater(.05, place)                                   # the first showing lays the bar out again
    centre = Foundation.NSNotificationCenter.defaultCenter()
    for name in ("NSWindowDidResizeNotification", "NSWindowDidExitFullScreenNotification", "NSWindowDidBecomeKeyNotification", "NSWindowDidResignKeyNotification"):
        centre.addObserverForName_object_queue_usingBlock_(name, win, None, keep)


def main():
    port = free_port()
    server = trainer.serve(port, os.path.join(trainer.APPDIR, "data"))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{port}/"
    try:
        import webview
        mac, win, page = sys.platform == "darwin", sys.platform == "win32", Page()
        window = webview.create_window("MultiCheview", url + ("?win=mac" if mac else ""), width=1360, height=880, min_size=(960, 640),
                                       background_color="#0c0c0d", js_api=page if mac or win else None)
        if mac:
            page._window = window
            page._watch()
            window.events.before_show += lambda: blend_title_bar(window)
        elif win:
            window.events.before_show += lambda: fit_to_screen(window, page)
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
