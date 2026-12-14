#!/bin/bash
# Downloads real photographs from Wikimedia Commons (free licences: CC BY / CC BY-SA, see backgrounds/CREDITS.md)
# into backgrounds/<name>.jpg (1920px wide) plus a small thumbnail <name>-t.jpg for the Settings picker.
# The older drawn SVG scenes are removed once the photos are in place.
cd "$(dirname "$0")" || exit 1
mkdir -p backgrounds
UA="MultiP-awn/0.1 (personal chess trainer; photo wallpapers from Wikimedia Commons)"
ok=0
while IFS='|' read -r stem file; do
  [ -z "$stem" ] && continue
  out="backgrounds/$stem.jpg"
  [ -s "$out" ] && { echo "present $stem"; continue; }
  enc=$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1].replace(" ","_")))' "$file")
  curl -fsSL -A "$UA" -o "$out.tmp" "https://commons.wikimedia.org/wiki/Special:FilePath/$enc?width=1920"
  if [ -s "$out.tmp" ] && [ "$(wc -c < "$out.tmp")" -gt 50000 ] && file "$out.tmp" | grep -qi "JPEG"; then
    mv "$out.tmp" "$out"
    sips -Z 1920 "$out" >/dev/null 2>&1
    sips -Z 480 "$out" --out "backgrounds/$stem-t.jpg" >/dev/null 2>&1
    echo "ok      $stem ($(wc -c < "$out") bytes)"
    ok=$((ok+1))
  else
    rm -f "$out.tmp"
    echo "FAILED  $stem  ($file)"
  fi
  sleep 2
done <<'LIST'
alpine-lake|Lake Clearwater, Canterbury, New Zealand 02.jpg
autumn-trees|Foliage in autumn colors at Kellostapuli in Kolari, Lapland, Finland, 2021 September.jpg
night-mountains|Copper Breaks State Park with the Milky Way Galaxy.jpg
misty-valley|Hommikune udu Kakerdaja rabas.jpg
mountains-dawn|Mountain reflections on Lake Nero, Alta Val Nambrone, Twilight.jpg
pine-forest|Forest near Punainenhiekka at Pallasjärvi in Pallas-Yllästunturi National Park, Kittilä, Lapland, Finland, 2021 September.jpg
sunset-sea|Sunset on the coast of Miyajima island, 20240816 1803 4107.jpg
torii-dusk|Itsukushima-jinja torii at sunset, Miyajima, Japan, 20240816 1812 4144.jpg
old-china-town|Lijiang Yunnan Old-town-01.jpg
japanese-house|Gassho-style houses at World Heritage Site in Shirakawa Village, Gifu, Japan (220).jpg
waterfall|Beech Forest (AU), Great Otway National Park, Beauchamp Falls -- 2019 -- 1271.jpg
rainforest|Quinault Rain Forest June 2018 011.jpg
staunton|Chess game Staunton No. 6 perfil view 8.jpg
pawns|Schachfiguren, Bauern -- 2022 -- 0022 (bw).jpg
tiger|Bengal tiger (Panthera tigris tigris) female 3.jpg
newspaper|20210930 Wochenspiegel Merchweiler.jpg
dunes|Sossusvlei Dune Rippled cropped.jpg
icy-forest|Ледяной лес.jpg
city-night|New York City at night HDR.jpg
waves|Breaking waves, Sète cf03.jpg
library|Long Room Interior, Trinity College Dublin, Ireland - Diliff.jpg
aurora|Aurora in Abisko near Torneträsk.jpg
cherry-rails|Rail tracks and cherry trees in Ashino Park.jpg
LIST
echo "downloaded $ok new photos"
# drop the drawn scenes that were not replaced by a photo of the same name, plus the two that have no photo
if [ "$ok" -ge 1 ]; then
  rm -f backgrounds/sakura-pagoda.svg backgrounds/city-night.svg
  for s in backgrounds/*.svg; do b=$(basename "$s" .svg); [ -f "backgrounds/$b.jpg" ] && rm -f "$s"; done
fi
echo "ALL DONE"
