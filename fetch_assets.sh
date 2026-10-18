#!/bin/bash
# One-time download of open-licensed chess data used by Multichess:
#  - opening book (Lichess chess-openings, CC0)   -> openings/*.tsv
#  - extra piece sets (from the Lichess "lila" repo; each set has its own free licence, see pieces/COPYING.md)
cd "$(dirname "$0")" || exit 1
RAW=https://raw.githubusercontent.com/lichess-org
mkdir -p openings pieces
[ "$1" = "pieces" ] || for f in a b c d e; do
  curl -fsSL -o "openings/$f.tsv" "$RAW/chess-openings/master/$f.tsv" && echo "openings/$f.tsv ok" || echo "openings/$f.tsv FAILED"
done
curl -fsSL -o pieces/COPYING.md "$RAW/lila/master/COPYING.md" || echo "licence list FAILED"
# every set below has a free licence listed in pieces/COPYING.md (sets without a stated licence are left out)
SETS="merida alpha chessnut spatial celtic caliente anarcandy mpchess kosal maestro
  california cardinal chess7 companion cooke disguised dubrovny fantasy firi fresca gioco horsey icpieces
  kiwen-suwi leipzig letter minimal-warmth papercut pirouetti pixel rhosgfx shahi-ivory-brown
  shapes staunty tatiana totoy xkcd"
for s in $SETS; do
  [ -f "pieces/$s/bP.svg" ] && { echo "pieces/$s present"; continue; }
  mkdir -p "pieces/$s"; ok=1
  for c in wK wQ wR wB wN wP bK bQ bR bB bN bP; do
    curl -fsSL -o "pieces/$s/$c.svg" "$RAW/lila/master/public/piece/$s/$c.svg" ||
      curl -fsSL -o "pieces/$s/$c.svg" "$RAW/lila/master/public/piece/$(echo "${s:0:1}" | tr a-z A-Z)${s:1}/$c.svg" || ok=0
  done
  if [ $ok = 1 ]; then echo "pieces/$s ok"; else echo "pieces/$s skipped"; rm -rf "pieces/$s"; fi
done
# our own fixes of downloaded sets (e.g. single-tip Spatial bishop)
[ -d pieces_overrides ] && cp -R pieces_overrides/. pieces/
echo "ALL DONE"
