"""In-app updates for the packaged MultiCheview.

Releases are published as GitHub release assets of this repository, next to a small YAML file per platform
(`latest.yml` for Windows, `latest-mac.yml` for macOS, `latest-android-arm64.yml` for phones, read by mobile/backend.js) that says which installer is the newest one:

    version: 0.1.2
    releaseDate: '2026-10-12T10:00:00Z'
    path: MultiCheview-Setup-0.1.2.exe
    sha512: <base64>
    size: 99540688
    releaseNotes: |
      - what changed

The app reads that file, offers the update, downloads the installer, checks its SHA-512 and applies it:
Windows runs the Inno Setup installer silently over the current install and starts the app again; macOS swaps the
.app bundle in place once the old process has quit.
"""
import base64
import hashlib
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request

from version import __version__

REPO = "fayzullayev1s/multicheview"
FEED_BASE = os.environ.get("MULTICHEVIEW_UPDATE_URL") or f"https://github.com/{REPO}/releases/latest/download/"
import platform


def _feed_file():
    if sys.platform == "win32":
        return "latest.yml"
    if sys.platform == "darwin":
        return "latest-mac.yml"
    return "latest-linux.yml" if platform.machine().lower() in ("x86_64", "amd64") else "latest-linux-arm64.yml"


FEED_FILE = _feed_file()
FROZEN = getattr(sys, "frozen", False)
APPIMAGE = os.environ.get("APPIMAGE") if sys.platform.startswith("linux") else None      # path of the running .AppImage, if any
CAN_INSTALL = FROZEN and (sys.platform != "linux" or bool(APPIMAGE))
UA = {"User-Agent": f"MultiCheview/{__version__}"}

LOG = os.path.join(tempfile.gettempdir(), "multicheview-update.log")      # what the updater did, for when an update does not go through


def _log(msg):
    try:
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + msg + "\n")
    except OSError:
        pass


_lock = threading.Lock()
_state = {"phase": "idle", "done": 0, "total": 0, "error": None}      # idle | downloading | verifying | installing | error
_info = None                                                          # last feed result


def parse_yaml(text):
    """The tiny subset the feed uses: `key: value` lines and `key: |` blocks. Not a general YAML parser."""
    out, key, block = {}, None, []
    for line in text.splitlines():
        if key is not None:
            if line.startswith((" ", "\t")) or not line.strip():
                block.append(line.strip())
                continue
            out[key] = "\n".join(block).strip()
            key, block = None, []
        m = re.match(r"^([A-Za-z0-9_]+):\s*(.*)$", line)
        if not m:
            continue
        k, v = m.group(1), m.group(2).strip()
        if v in ("|", ">"):
            key, block = k, []
        else:
            if len(v) >= 2 and v[0] == v[-1] and v[0] in "'\"":
                v = v[1:-1]
            out[k] = v
    if key is not None:
        out[key] = "\n".join(block).strip()
    return out


def dump_yaml(d):
    lines = []
    for k, v in d.items():
        if "\n" in str(v):
            lines.append(f"{k}: |")
            lines += ["  " + ln for ln in str(v).splitlines()]
        elif k in ("releaseDate",) or not re.fullmatch(r"[A-Za-z0-9_.\-]+", str(v)):
            lines.append(f"{k}: '{v}'")
        else:
            lines.append(f"{k}: {v}")
    return "\n".join(lines) + "\n"


def vtuple(v):
    return tuple(int(x) for x in re.findall(r"\d+", v.split("-")[0])[:4])


def _get(url, timeout=10):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout)


def check():
    """Fetch the feed and compare. Never raises: a failed check just reports the error."""
    global _info
    info = {"current": __version__, "available": False, "canInstall": CAN_INSTALL, "error": None}
    try:
        with _get(FEED_BASE + FEED_FILE) as r:
            feed = parse_yaml(r.read().decode("utf-8", "replace"))
        latest = feed.get("version", "")
        if not latest or not feed.get("path"):
            raise ValueError("bad feed")
        info.update(latest=latest, notes=feed.get("releaseNotes", ""), size=int(feed.get("size") or 0), date=feed.get("releaseDate", ""),
                    available=vtuple(latest) > vtuple(__version__), _feed=feed)
    except Exception as e:                                           # offline, no release yet, GitHub down ...
        info["error"] = str(e)[:200]
    _info = info
    return {k: v for k, v in info.items() if not k.startswith("_")}


def status():
    with _lock:
        return dict(_state)


def _set(**kw):
    with _lock:
        _state.update(kw)


def start_install(on_exit):
    """Download, verify and apply the update in a background thread. `on_exit` quits the app once the installer is launched."""
    if not CAN_INSTALL:
        raise RuntimeError("updates are only applied to the installed app")
    if _info is None or not _info.get("available"):
        raise RuntimeError("no update to install")
    if status()["phase"] in ("downloading", "verifying", "installing"):
        return
    _set(phase="downloading", done=0, total=_info.get("size", 0), error=None)
    threading.Thread(target=_run, args=(dict(_info["_feed"]), on_exit), daemon=True).start()


def _run(feed, on_exit):
    try:
        name = os.path.basename(feed["path"])
        dest_dir = tempfile.mkdtemp(prefix="multicheview-update-")
        dest = os.path.join(dest_dir, name)
        h = hashlib.sha512()
        with _get(FEED_BASE + urllib.parse.quote(name), timeout=30) as r, open(dest, "wb") as f:
            _set(total=int(r.headers.get("Content-Length") or feed.get("size") or 0))
            while True:
                chunk = r.read(256 * 1024)
                if not chunk:
                    break
                f.write(chunk)
                h.update(chunk)
                _set(done=_state["done"] + len(chunk))
        _set(phase="verifying")
        if feed.get("sha512") and base64.b64encode(h.digest()).decode() != feed["sha512"]:
            raise ValueError("the downloaded file is damaged (checksum mismatch)")
        _set(phase="installing")
        _log(f"downloaded {name} ({_state['done']} bytes), checksum ok, starting the installer")
        _apply(dest, feed.get("version", ""))
        time.sleep(0.8)
        _log("installer started, quitting")
        on_exit()
    except Exception as e:
        _log("failed: " + repr(e))
        _set(phase="error", error=str(e)[:300])


def _apply(path, version):
    if sys.platform == "win32":
        flags = 0x00000008 | 0x00000200 | 0x08000000        # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW
        subprocess.Popen([path, "/SILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/CLOSEAPPLICATIONS", "/FORCECLOSEAPPLICATIONS", "/RELAUNCH=1",
                          "/LOG=" + os.path.join(os.path.dirname(path), "installer.log")],
                         creationflags=flags, close_fds=True)
    elif sys.platform == "darwin":
        _apply_mac(path)
    elif sys.platform.startswith("linux") and APPIMAGE:
        _apply_appimage(path)
    else:
        raise RuntimeError("automatic updates are not available on this system")


def app_bundle():
    """.../MultiCheview.app for the running executable, or None."""
    p = os.path.realpath(sys.executable)
    while p and p != os.path.dirname(p):
        if p.endswith(".app"):
            return p
        p = os.path.dirname(p)
    return None


def _apply_mac(dmg):
    bundle = app_bundle()
    if not bundle or not os.access(os.path.dirname(bundle), os.W_OK):
        subprocess.Popen(["open", dmg])                              # cannot replace in place (read-only location): show the disk image
        raise RuntimeError("could not replace the app here; the new disk image was opened, drag MultiCheview to Applications")
    mnt = tempfile.mkdtemp(prefix="multicheview-mnt-")
    subprocess.check_call(["hdiutil", "attach", "-nobrowse", "-readonly", "-mountpoint", mnt, dmg], stdout=subprocess.DEVNULL)
    try:
        src = next((os.path.join(mnt, n) for n in os.listdir(mnt) if n.endswith(".app")), None)
        if not src:
            raise RuntimeError("no app inside the disk image")
        staged = os.path.join(os.path.dirname(bundle), ".MultiCheview-update.app")
        subprocess.call(["rm", "-rf", staged])
        subprocess.check_call(["ditto", src, staged])
    finally:
        subprocess.call(["hdiutil", "detach", "-quiet", mnt])
    script = os.path.join(tempfile.mkdtemp(prefix="multicheview-swap-"), "swap.sh")
    with open(script, "w") as f:
        f.write(f"""#!/bin/bash
while kill -0 {os.getpid()} 2>/dev/null; do sleep 0.3; done
rm -rf "{bundle}" && mv "{staged}" "{bundle}"
xattr -dr com.apple.quarantine "{bundle}" 2>/dev/null
open "{bundle}"
""")
    os.chmod(script, 0o755)
    subprocess.Popen(["/bin/bash", script], start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def _apply_appimage(new_file):
    """Linux: swap the running .AppImage for the downloaded one (renaming over a running file is fine on Linux) and start it once
    this process has quit: until then the port is taken, and on another port the page's settings look lost."""
    import shutil
    target = APPIMAGE
    staged = target + ".update"
    shutil.copyfile(new_file, staged)
    os.chmod(staged, 0o755)
    os.replace(staged, target)
    env = {k: v for k, v in os.environ.items() if k not in ("APPIMAGE", "APPDIR", "ARGV0", "OWD")}
    script = 'while kill -0 "$1" 2>/dev/null; do sleep 0.1; done; exec "$2"'
    subprocess.Popen(["/bin/sh", "-c", script, "sh", str(os.getpid()), target], start_new_session=True, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
