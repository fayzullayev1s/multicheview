"""The app's first name, "Multichess" (up to version 0.2.0). Kept in this one place (and in installer.iss, which clears the
old Windows install): without it, the reviews and settings made by those versions would seem to be gone after an update.

On the first start under the new name the old data folder is moved, with everything in it. On a Mac the page's own storage
(settings, favourites, solved puzzles) lives in a WebKit folder named after the bundle id, so that one moves too, and an app
that was updated in place is renamed from Multichess.app.
"""
import os
import shutil
import subprocess
import sys
import time
import urllib.request

NAME, SLUG, MAC_ID = "Multichess", "multichess", "app.multichess.desktop"
NEW_NAME, NEW_SLUG, NEW_MAC_ID = "MultiP-awn", "multip-awn", "com.multipawn.desktop"
RENAMED_FLAG = "--renamed"


def data_dir(name, slug):
    if sys.platform == "darwin":
        return os.path.expanduser("~/Library/Application Support/" + name)
    if sys.platform.startswith("win"):
        return os.path.join(os.environ.get("APPDATA") or os.path.expanduser("~"), name)
    return os.path.join(os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share"), slug)


def app_running():
    """Is a copy of the app open (the old one, as its folder is still there)? Its files must not be moved from under it."""
    try:
        with urllib.request.urlopen("http://127.0.0.1:8770/api/ping", timeout=1) as r:
            return r.status == 200
    except OSError:
        return False


def _move(old, new, wait=8.0):
    """Rename a folder: all of it or nothing. Windows refuses while a file inside is open, and the old version's web view
    closes a moment after its window, so keep trying for a while."""
    end = time.time() + wait
    while True:
        try:
            os.rename(old, new)
            return True
        except OSError:
            if sys.platform != "win32" or time.time() > end:
                return False
            time.sleep(0.4)


def user_dir():
    """The app's data folder, taking over the old one when there is one. While that cannot be moved it is still the one to use."""
    old, new = data_dir(NAME, SLUG), data_dir(NEW_NAME, NEW_SLUG)
    if os.path.isdir(new) and not os.listdir(new):
        os.rmdir(new)
    if not os.path.isdir(old) or os.path.exists(new):
        return new
    busy = app_running()
    if sys.platform == "darwin":
        _adopt_webkit(busy)
    if busy or not _move(old, new):
        return old
    for ext in (".log", ".log.old"):
        if os.path.exists(os.path.join(new, SLUG + ext)):
            os.replace(os.path.join(new, SLUG + ext), os.path.join(new, NEW_SLUG + ext))
    return new


def _adopt_webkit(busy):
    root = os.path.expanduser("~/Library/WebKit/")
    old, new = root + MAC_ID, root + NEW_MAC_ID
    if not os.path.isdir(old) or os.path.exists(new):
        return
    if busy or not _move(old, new):
        try:
            shutil.copytree(old, new + ".part", dirs_exist_ok=True)
            os.rename(new + ".part", new)
        except (OSError, shutil.Error):
            shutil.rmtree(new + ".part", ignore_errors=True)


def rename_mac_app(bundle):
    """An old version updates itself in place, so the new app starts out as Multichess.app. Rename it and start it again
    (a small helper does it once this process has quit). True = quit now."""
    if not bundle or os.path.basename(bundle) != NAME + ".app" or RENAMED_FLAG in sys.argv:
        return False
    target = os.path.join(os.path.dirname(bundle), NEW_NAME + ".app")
    if os.path.exists(target) or not os.access(os.path.dirname(bundle), os.W_OK):
        return False
    script = 'while kill -0 "$1" 2>/dev/null; do sleep 0.1; done; mv "$2" "$3" && exec open "$3"; exec open "$2" --args ' + RENAMED_FLAG
    subprocess.Popen(["/bin/sh", "-c", script, "sh", str(os.getpid()), bundle, target], start_new_session=True,
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return True
