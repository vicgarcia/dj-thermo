#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = [
#     "pillow>=11",
# ]
# ///
"""
align_fixture.py - write a downscaled grayscale copy of the sample visual frame for the align tests.

Node has no JPEG decoder, so src/core/align.test.ts reads raw 8-bit gray pixels instead. Writes
tests/fixtures/golden/visual_gray.u8 (row-major, one byte per pixel) and visual_gray.json (its
size). A 4x downscale (2016x1512, ~3 MB) keeps the footprint at ~1.5x thermal resolution, enough
for the fit to land on the golden. Run once; the outputs are committed.

    scripts/align_fixture.py
"""

import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = ROOT / "tests" / "fixtures"
GOLDEN = FIXTURES / "golden"
VISUAL = FIXTURES / "DJI_20260920110419_0005_V_wp06.JPG"

FACTOR = 4


def main():
    im = Image.open(VISUAL).convert("L")
    small = im.resize((im.width // FACTOR, im.height // FACTOR), Image.LANCZOS)
    (GOLDEN / "visual_gray.u8").write_bytes(small.tobytes())
    meta = {"source": VISUAL.name, "factor": FACTOR, "width": small.width, "height": small.height}
    (GOLDEN / "visual_gray.json").write_text(json.dumps(meta, indent=2) + "\n")
    print(f"wrote visual_gray.u8 {small.width}x{small.height}")


if __name__ == "__main__":
    main()
