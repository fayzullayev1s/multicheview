#!/bin/bash
# macOS: wrap dist/MultiP-awn.app into a drag-to-Applications disk image.   usage: ./make_dmg.sh [version]
set -e
cd "$(dirname "$0")"
VERSION="${1:-$(python3 -c "import version; print(version.__version__)")}"
[ -d dist/MultiP-awn.app ] || { echo "run python build_app.py first"; exit 1; }
STAGE="build_app/dmg-stage"
mkdir -p "$STAGE"
find "$STAGE" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
cp -R dist/MultiP-awn.app "$STAGE/"
ln -s /Applications "$STAGE/Applications"
OUT="dist/MultiP-awn-$VERSION.dmg"
hdiutil create -volname "MultiP-awn" -srcfolder "$STAGE" -ov -format UDZO "$OUT"
rm -rf "$STAGE" dist/MultiP-awn.app   # leftovers would show up as extra "MultiP-awn" entries in Spotlight; the dmg is the product
echo "built $OUT ($(du -h "$OUT" | cut -f1))"
