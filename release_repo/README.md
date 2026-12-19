<p align="center">
  <img src="icon.png" width="96" alt="MultiPawn">
</p>

<h1 align="center">MultiPawn Releases</h1>

<p align="center">
  Download page and update feed for <b>MultiPawn</b>, a chess game-review trainer for desktop and Android with Stockfish built in.<br>
  <a href="../../releases/latest"><b>Download the latest version</b></a>
</p>

---

## What is MultiPawn?

MultiPawn pulls your games from chess.com, reviews them with **Stockfish 19** on your own computer and turns your mistakes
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
| Windows | `MultiPawn-Setup-<version>.exe` | Windows 10 / 11, 64-bit |
| macOS | `MultiPawn-<version>.dmg` | A recent macOS on Apple Silicon (M1 or newer) |
| Linux (ARM64) | `MultiPawn-<version>-aarch64.AppImage` | A recent distribution on a 64-bit ARM computer |
| Linux (64-bit Intel/AMD) | `MultiPawn-<version>-x86_64.AppImage` | coming soon |
| Android | `MultiPawn-<version>-android-arm64.apk` | Android 9 or newer, a 64-bit phone (almost every phone since 2017) |
| Android (older phones) | `MultiPawn-<version>-android-arm32.apk` | Android 9 or newer, a 32-bit phone |

Get them from the [latest release](../../releases/latest).

### Install

**Windows**: run the `.exe`. The app is not code-signed yet, so SmartScreen may say "unknown publisher":
click *More info → Run anyway*.

**macOS**: open the `.dmg` and drag MultiPawn to *Applications*. The first time, right-click the app and choose *Open*
(the app is not notarised yet).

**Linux**: download the AppImage, make it executable and run it:

```bash
chmod +x MultiPawn-*.AppImage
./MultiPawn-*.AppImage
```

If it complains about FUSE, install it (`libfuse2`, on Ubuntu 24.04 `libfuse2t64`) or start it with
`APPIMAGE_EXTRACT_AND_RUN=1 ./MultiPawn-*.AppImage`. On Linux MultiPawn opens in your default web browser (it is the
same app, served locally on your computer) and closes itself some minutes after you close the browser tab.

**Android**: open the `.apk` on your phone and allow installing from this source when asked. The app is not on
Google Play yet. The engine runs on the phone itself, so a game review takes a few minutes. The first time,
and for an update from 0.3.0 or older, download the newer `.apk` and open it; later versions update themselves (see
Updates). Your games and reviews stay: do not uninstall the old app first.

## Updates

MultiPawn checks this repository when it starts and tells you when a newer version is out. Press **Update now** and it
downloads the new version, installs it and restarts, nothing to download by hand (on Linux this works when you run the
AppImage). On Android, versions after 0.3.0 download the update the same way and Android asks you to confirm it; the
first time it also asks to allow installs from MultiPawn. You can also check at any time in
*Settings → Data → Updates*, or switch the automatic check off there.

The update feed is a small file attached to every release: `latest.yml` (Windows), `latest-mac.yml` (macOS) and
`latest-linux.yml` / `latest-linux-arm64.yml` (Linux), `latest-android-arm64.yml` /
`latest-android-arm32.yml` (Android), each carrying the version, the installer name, its SHA-512 checksum and the
release notes. The app verifies the checksum before installing anything.

## Privacy

Everything runs locally. The app talks to the internet only to read **your public games from chess.com's published-data
API** and to **check this page for updates**. No account, no analytics, no tracking.

## Licence and source

MultiPawn is free software, released under the **GNU General Public License v3.0** (see [LICENSE](LICENSE)).
It bundles and builds on open-source components, listed with their licences in [THIRD_PARTY.md](THIRD_PARTY.md):
[Stockfish](https://stockfishchess.org) (GPL-3.0), [python-chess](https://github.com/niklasf/python-chess) (GPL-3.0),
piece sets from the [Lichess](https://github.com/lichess-org/lila) project, opening names from
[lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0) and photographs from Wikimedia Commons.

The complete corresponding source code of any release is available on request: open an
[issue](../../issues/new) and it will be provided. This repository only distributes the finished apps.

## Feedback

Found a bug or have an idea? [Open an issue](../../issues/new).

---

<sub>MultiPawn is not affiliated with chess.com, Lichess or the Stockfish team.</sub>
