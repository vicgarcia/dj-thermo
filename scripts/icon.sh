#!/usr/bin/env bash
# renders build/icon.svg into the packaged apps' icons, which electron-builder picks up from build/:
#
#   build/icon.icns  macOS, on the macOS icon grid (needs macOS iconutil; skipped elsewhere)
#   build/icon.png   the dock icon in dev
#   build/icon.ico   windows, and the window icon in dev there: the tile alone, without the macOS
#                    grid's padding and shadow, since windows icons fill their square
#
# needs rsvg-convert (brew install librsvg) or ImageMagick's magick, and node.
#
#   scripts/icon.sh

set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
# under git bash on windows, a path native tools read as well (C:/...): an argument like
# PNG32:/tmp/x isn't translated for them
if command -v cygpath >/dev/null; then tmp="$(cygpath -m "$tmp")"; fi

# render <svg> <size> <png>
render() {
  if command -v rsvg-convert >/dev/null; then
    rsvg-convert -w "$2" -h "$2" "$1" -o "$3"
  else
    # magick renders svg at its own size: render large, then downscale with a good filter
    magick -background none -density 384 "$1" -filter Lanczos -resize "${2}x${2}" -depth 8 "PNG32:$3"
  fi
}

if command -v iconutil >/dev/null; then
  iconset="$tmp/icon.iconset"
  mkdir -p "$iconset"
  for size in 16 32 128 256 512; do
    render build/icon.svg "$size" "$iconset/icon_${size}x${size}.png"
    render build/icon.svg $((size * 2)) "$iconset/icon_${size}x${size}@2x.png"
  done
  iconutil -c icns "$iconset" -o build/icon.icns
  echo "wrote build/icon.icns"
else
  echo "skipped build/icon.icns (iconutil is macOS only)"
fi
render build/icon.svg 512 build/icon.png
echo "wrote build/icon.png"

# the 824 px tile with a 16 px margin, and no shadow (it would be cut off at the edge)
windows="$tmp/icon-windows.svg"
sed -e 's/viewBox="0 0 1024 1024"/viewBox="84 84 856 856"/' -e 's/ filter="url(#shadow)"//' build/icon.svg >"$windows"
pngs=()
# what windows asks for: 16-48 in lists and the taskbar at 100-200 % scaling, 256 for large views
for size in 16 20 24 32 40 48 64 256; do
  render "$windows" "$size" "$tmp/ico-$size.png"
  pngs+=("$tmp/ico-$size.png")
done
node scripts/ico.mjs build/icon.ico "${pngs[@]}"
