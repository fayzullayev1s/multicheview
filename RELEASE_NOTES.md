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
