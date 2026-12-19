# MultiPawn

A private chess game-review trainer that runs entirely on your own computer.

- Pull your recent **chess.com** games (30 at a time) and review the ones you pick with a local **Stockfish 19**.
- Move-by-move review (Brilliant … Blunder), accuracy, estimated game rating, time spent per move, best-move arrows.
- Puzzles built from your own mistakes: Daily Puzzle, Puzzle Rush, Puzzle Battle, Custom sets, spaced repetition.
- Insights: openings, clock/time-pressure, progress chart, weekly plan.
- Play against Stockfish with live move feedback and an eval bar.
- Board themes, piece sets, photo backgrounds. O‘zbekcha, Русский, English, Français, Deutsch, 中文, العربية, Español.

Nothing leaves your computer except requests to chess.com (your games) and, optionally, the Lichess opening explorer.

## Install (users)

Download the installer from the **Releases** page:

| Platform | File |
|---|---|
| macOS | `MultiPawn-<version>.dmg` — drag *MultiPawn* to *Applications* |
| Windows | `MultiPawn-Setup-<version>.exe` |

Stockfish is bundled, there is nothing else to install. The builds are not code-signed yet, so macOS asks you to
right-click → *Open* the first time, and Windows SmartScreen shows "More info → Run anyway".

## Run from source (developers)

```bash
python3 -m venv venv && . venv/bin/activate
pip install -r requirements.txt
python build.py                       # assembles review.html from ui/, i18n/ and rules.js
python trainer.py --engine /path/to/stockfish      # then open http://127.0.0.1:8770
# or the desktop window:  python app.py
```

Optional downloads (`fetch_assets.sh`): extra piece sets and the full Lichess opening book.
`openings/` (CC0 Lichess opening names) and `backgrounds/` (CC BY / CC BY-SA photos, see `backgrounds/CREDITS.md`) are in the repo.

## Build the installers

```bash
pip install -r requirements-build.txt
python build_app.py --engine /path/to/stockfish          # dist/MultiPawn.app  or  dist/MultiPawn/
./make_dmg.sh                                            # macOS  -> dist/MultiPawn-<version>.dmg
# Windows: ISCC installer.iss                            #        -> dist/MultiPawn-Setup-<version>.exe
```

## Licence

MultiPawn is released under the **GNU GPL v3** (see `LICENSE`) because it ships Stockfish and python-chess, both GPL-3.0.
Third-party material and its licences are listed in `THIRD_PARTY.md`.
