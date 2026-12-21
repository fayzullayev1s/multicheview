<p align="center">
  <img src="assets/icon.png" width="112" alt="MultiCheview">
</p>

<h1 align="center">MultiCheview</h1>

<p align="center">
  A chess game-review trainer for Mac, Windows, Linux and Android with Stockfish built in.<br>
  <sub>Called Multichess up to version 0.2.0 and MultiPawn in 0.3.</sub><br>
  <a href="../../releases/latest"><b>Download the latest version</b></a>
</p>

<p align="center">
  <img alt="macOS" src="https://img.shields.io/badge/macOS-Apple%20Silicon-111?logo=apple">
  <img alt="Windows 10 and 11" src="https://img.shields.io/badge/Windows-10%20%2F%2011-2b6cb0">
  <img alt="Linux ARM64" src="https://img.shields.io/badge/Linux-ARM64-b7791f">
  <img alt="Android 9 or newer" src="https://img.shields.io/badge/Android-9%2B-2bd38c">
  <img alt="License GPL-3.0" src="https://img.shields.io/badge/license-GPL--3.0-555">
</p>

---

## What is MultiCheview?

MultiCheview pulls your games from chess.com, reviews them with **Stockfish 19** on your own computer and turns your mistakes
into training. Nothing to install besides the app itself: the engine is inside.

- **Game review**: move-by-move classification (brilliant … blunder), accuracy, estimated game rating, time per move, best-move arrows
- **Puzzles from your own games**: Daily, Rush, Battle, Custom, spaced repetition
- **Insights**: openings, clock use, progress over time, a weekly plan
- **Play Stockfish** at several levels with live move feedback
- **Looks the way you like**: board themes, 15 piece sets, photo backgrounds, 8 languages: O‘zbekcha, Русский, English, Français, Deutsch, 中文, العربية, Español
- **Private by design**: your games and reviews stay on your computer

## Download

| Platform | File | Requirements |
|---|---|---|
| Windows | `MultiCheview-Setup-<version>.exe` | Windows 10 / 11, 64-bit |
| macOS | `MultiCheview-<version>.dmg` | A recent macOS on Apple Silicon (M1 or newer) |
| Linux (ARM64) | `MultiCheview-<version>-aarch64.AppImage` | A recent distribution on a 64-bit ARM computer |
| Linux (64-bit Intel/AMD) | `MultiCheview-<version>-x86_64.AppImage` | coming soon |
| Android | `MultiCheview-<version>-android-arm64.apk` | Android 9 or newer, a 64-bit phone (almost every phone since 2017) |
| Android (older phones) | `MultiCheview-<version>-android-arm32.apk` | Android 9 or newer, a 32-bit phone |

Get them from the [latest release](../../releases/latest).

### Install

**Windows**: run the `.exe`. The app is not code-signed yet, so SmartScreen may say "unknown publisher":
click *More info → Run anyway*.

**macOS**: open the `.dmg` and drag MultiCheview to *Applications*. The first time, right-click the app and choose *Open*
(the app is not notarised yet).

**Linux**: download the AppImage, make it executable and run it:

```bash
chmod +x MultiCheview-*.AppImage
./MultiCheview-*.AppImage
```

If it complains about FUSE, install it (`libfuse2`, on Ubuntu 24.04 `libfuse2t64`) or start it with
`APPIMAGE_EXTRACT_AND_RUN=1 ./MultiCheview-*.AppImage`. On Linux MultiCheview opens in your default web browser (it is the
same app, served locally on your computer) and closes itself some minutes after you close the browser tab.

**Android**: open the `.apk` on your phone and allow installing from this source when asked. The app is not on
Google Play yet. The engine runs on the phone itself, so a game review takes a few minutes. The first time,
and for an update from 0.3.0 or older, download the newer `.apk` and open it; later versions update themselves (see
Updates). Your games and reviews stay: do not uninstall the old app first.

## Updates

MultiCheview checks this repository when it starts and tells you when a newer version is out. Press **Update now** and it
downloads the new version, installs it and restarts, nothing to download by hand (on Linux this works when you run the
AppImage). On Android, versions after 0.3.0 download the update the same way and Android asks you to confirm it; the
first time it also asks to allow installs from MultiCheview. You can also check at any time in
*Settings → Data → Updates*, or switch the automatic check off there.

The update feed is a small file attached to every release: `latest.yml` (Windows), `latest-mac.yml` (macOS) and
`latest-linux.yml` / `latest-linux-arm64.yml` (Linux), `latest-android-arm64.yml` /
`latest-android-arm32.yml` (Android), each carrying the version, the installer name, its SHA-512 checksum and the
release notes. The app verifies the checksum before installing anything.

## Privacy

Everything runs locally. The app talks to the internet only to read **your public games from chess.com's published-data
API** and to **check this page for updates**. No account, no analytics, no tracking.

## Build from source

```bash
git clone https://github.com/fayzullayev1s/multicheview.git && cd multicheview
python3 -m venv venv && . venv/bin/activate
pip install -r requirements.txt
python build.py                       # assembles review.html from ui/, i18n/ and rules.js
python trainer.py --engine /path/to/stockfish      # then open http://127.0.0.1:8770
# or the desktop window:  python app.py
```

Optional downloads (`fetch_assets.sh`): extra piece sets and the full Lichess opening book.
`openings/` (CC0 Lichess opening names) and `backgrounds/` (CC BY / CC BY-SA photos, see `backgrounds/CREDITS.md`) are in the repo.

### Build the installers

```bash
pip install -r requirements-build.txt
python build_app.py --engine /path/to/stockfish          # dist/MultiCheview.app  or  dist/MultiCheview/
./make_dmg.sh                                            # macOS  -> dist/MultiCheview-<version>.dmg
# Windows: build_windows.ps1                             #        -> dist/MultiCheview-Setup-<version>.exe
./build_linux.sh                                         # Linux  -> dist/MultiCheview-<version>-<cpu>.AppImage
python android/sync.py && cd android && ./gradlew assembleRelease      # Android
```

| Path | What it is |
|---|---|
| `ui/`, `i18n/`, `rules.js` | The page: its look, its eight languages and the chess rules; `build.py` puts them together |
| `trainer.py`, `analyze_games.py`, `chesscom.py` | The local server, the game analysis and the chess.com download |
| `app.py`, `updater.py` | The desktop window and the in-app updates |
| `mobile/`, `android/` | The phone's version: the same page with its work done inside it, and the Android app around it |
| `legacy.py` | Brings over what versions up to 0.2.0 stored under the old name |

## Licence

MultiCheview is free software, released under the **GNU General Public License v3.0** (see [LICENSE](LICENSE)).
It bundles and builds on open-source components, listed with their licences in [THIRD_PARTY.md](THIRD_PARTY.md):
[Stockfish](https://stockfishchess.org) (GPL-3.0), [python-chess](https://github.com/niklasf/python-chess) (GPL-3.0),
piece sets from the [Lichess](https://github.com/lichess-org/lila) project, opening names from
[lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0) and photographs from Wikimedia Commons.

## Feedback

Found a bug or have an idea? [Open an issue](../../issues/new).

---

<sub>MultiCheview is not affiliated with chess.com, Lichess or the Stockfish team.</sub>
