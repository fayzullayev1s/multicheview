#!/bin/bash
# Linux: wrap dist/MultiCheview/ (from build_app.py) into a single-file AppImage.   usage: ./make_appimage.sh
set -e
cd "$(dirname "$0")"
case "$(uname -m)" in x86_64) AI=x86_64 ;; aarch64|arm64) AI=aarch64 ;; *) echo "unsupported CPU"; exit 1 ;; esac
PY=python3; [ -x venv/bin/python ] && PY=venv/bin/python
VERSION=$($PY -c "import version; print(version.__version__)")
[ -x dist/MultiCheview/MultiCheview ] || { echo "run python build_app.py first"; exit 1; }

AD=build_app/AppDir
rm -rf "$AD" && mkdir -p "$AD/usr/lib"
cp -R dist/MultiCheview "$AD/usr/lib/multicheview"
cat > "$AD/AppRun" <<'EOF'
#!/bin/sh
HERE="$(dirname "$(readlink -f "$0")")"
exec "$HERE/usr/lib/multicheview/MultiCheview" "$@"
EOF
chmod +x "$AD/AppRun"
cat > "$AD/multicheview.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=MultiCheview
Comment=Chess game-review trainer with Stockfish built in
Exec=MultiCheview
Icon=multicheview
Categories=Game;BoardGame;
Terminal=false
EOF
cp assets/icon.png "$AD/multicheview.png"
cp assets/icon.png "$AD/.DirIcon"

TOOL=build_app/appimagetool
if [ ! -x "$TOOL" ]; then
  curl -fsSL -o "$TOOL" "https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-$AI.AppImage"
  chmod +x "$TOOL"
fi
OUT="dist/MultiCheview-$VERSION-$AI.AppImage"
ARCH=$AI "$TOOL" --appimage-extract-and-run "$AD" "$OUT"
chmod +x "$OUT"
rm -rf "$AD"
echo "built $OUT ($(du -h "$OUT" | cut -f1))"
