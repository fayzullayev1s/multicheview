## Multichess 0.1.4

- Fixed: reviewing a long game no longer takes an hour. Every position now has a time budget (10 s for a short game, 2 s once a game passes 150 plies), so pawnless rook endings do not drag the review out.
- Fixed: the engine restarts itself if it ever hangs or stops, and the review picks up where it was.
- Review: the back / forward buttons keep stepping while you hold them.
- Review: if you leave while a review is running, you are asked whether to keep reviewing or cancel it.
- You can play against the bot (and use live analysis) while a review runs in the background.
- Pieces: a second click on the selected piece deselects it. A lifted piece glides to the pointer and leans a little as you drag it.
- Add your own piece set (twelve .svg or .png images named wK … bP) in Settings, Board.
- New Interface transparency slider (Settings, Interface) for use with a background picture.
- The analysis boxes and the history list no longer flash while something runs in the background.
- A small diagnostic log (multichess.log) is kept next to your data; send it if a review ever misbehaves.

## Multichess 0.1.3

- New: Game History updates by itself. A game you just finished on chess.com appears within a minute (and right when you come back to the app), no need to restart or log in again.
- Faster reviews: the engine now uses more of your processor (up to 8 threads, 512 MB hash instead of up to 4 threads and 256 MB). On the same Mac a review is about 1.8x faster. Stockfish does not run on graphics cards (no CUDA/GPU support), so more CPU threads is the way to speed it up.
- Right-click arrows are slimmer and softer, and start a little away from the piece instead of on top of it.
- Fixed: a piece you drag with the mouse no longer runs away from the pointer.
- Fixed: the "Analyzing the game" box and the "Downloading the update" message no longer flash while they update.

## Multichess 0.1.2

- Fixed: games with no moves (for example a draw agreed before the first move on chess.com) made "Start Review" do nothing. They are now labelled "No moves" in Game History and the review panel explains why there is nothing to review.
- Fixed: the macOS app showed version 0.0.0 in Finder's Get Info.
- New: Linux AppImage (ARM64). It opens Multichess in your web browser and updates itself like the other platforms.
- The page scrollbar is hidden on Game History and Settings (scrolling still works).

## Multichess 0.1.1

- New: in-app updates. Multichess checks for a newer version when it starts and offers a one-click update (Settings → Data → Updates).
- Fixed: on Windows a black console window opened behind the app. It is gone.
- Fixed: only the default piece set showed up in Settings. All ten extra piece sets are now built in.
- The Windows engine now runs at below-normal priority so the computer stays responsive during reviews.

## Multichess 0.1.0

First packaged release. A local chess.com game-review trainer with Stockfish 19 built in: nothing else to install.

- Pull your recent chess.com games, review the ones you pick with Stockfish 19
- Move-by-move review, accuracy, estimated game rating, time per move, best-move arrows
- Puzzles from your own mistakes: Daily, Rush, Battle, Custom, spaced repetition
- Insights: openings, clock, progress chart, weekly plan
- Play Stockfish with live move feedback; board themes, photo backgrounds; English / Русский / O‘zbekcha
