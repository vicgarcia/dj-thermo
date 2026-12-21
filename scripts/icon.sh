#!/usr/bin/env bash
# renders build/icon.svg into build/icon.icns (the packaged app's icon, picked up by electron-builder
# from build/) and build/icon.png (the dock icon in dev). needs rsvg-convert (brew install librsvg)
# and macOS iconutil.
#
#   scripts/icon.sh

set -euo pipefail
cd "$(dirname "$0")/.."
iconset="$(mktemp -d)/icon.iconset"
mkdir -p "$iconset"
for size in 16 32 128 256 512; do
  rsvg-convert -w "$size" -h "$size" build/icon.svg -o "$iconset/icon_${size}x${size}.png"
  rsvg-convert -w $((size * 2)) -h $((size * 2)) build/icon.svg -o "$iconset/icon_${size}x${size}@2x.png"
done
iconutil -c icns "$iconset" -o build/icon.icns
rsvg-convert -w 512 -h 512 build/icon.svg -o build/icon.png
echo "wrote build/icon.icns and build/icon.png"
