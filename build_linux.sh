#!/bin/bash
# Build the Linux AppImage on a Linux machine (x86_64 or arm64) from this source folder:   ./build_linux.sh
# Needs Ubuntu/Debian with sudo and internet. Result: dist/MultiCheview-<version>-<x86_64|aarch64>.AppImage
set -e
cd "$(dirname "$0")"
case "$(uname -m)" in
  x86_64)        SF=x86-64; AI=x86_64 ;;
  aarch64|arm64) SF=arm64;  AI=aarch64 ;;
  *) echo "unsupported CPU: $(uname -m)"; exit 1 ;;
esac

# some VM networks have a broken IPv6 route: prefer IPv4 and give pip more patience
grep -q 'precedence ::ffff:0:0/96' /etc/gai.conf 2>/dev/null || echo 'precedence ::ffff:0:0/96  100' | sudo tee -a /etc/gai.conf >/dev/null
export PIP_DEFAULT_TIMEOUT=60 PIP_RETRIES=10

echo "== system packages"
sudo apt-get update -qq
sudo apt-get install -y -qq python3-venv python3-pip curl binutils file zip

echo "== python env"
python3 -m venv venv
venv/bin/pip install -q --upgrade pip
venv/bin/pip install -q -r requirements-build.txt

echo "== stockfish ($SF)"
rm -rf sf && mkdir sf
curl -fsSL -o sf/sf.tar.gz "https://github.com/official-stockfish/Stockfish/releases/download/sf_19/stockfish-linux-$SF-universal.tar.gz"
tar -xzf sf/sf.tar.gz -C sf
ENGINE=$(find sf -type f -name 'stockfish*' ! -name '*.tar.gz' ! -name '*.md' ! -name '*.txt' | head -1)
[ -n "$ENGINE" ] || { echo "stockfish binary not found in the archive"; exit 1; }
chmod +x "$ENGINE"
echo "engine: $ENGINE"

echo "== app"
venv/bin/python build_app.py --engine "$ENGINE"
[ -x dist/MultiCheview/MultiCheview ] || { echo "build failed: dist/MultiCheview/MultiCheview missing"; exit 1; }

echo "== appimage"
./make_appimage.sh
ls -la dist/*.AppImage
