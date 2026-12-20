#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = [
#     "numpy>=2",
#     "pillow>=11",
#     "matplotlib>=3.9",
# ]
# ///
"""
goldens.py - write the reference outputs the TypeScript port is tested against.

Runs the Python thermal library from the old dji-thermal web viewer on the sample pair in
tests/fixtures and writes tests/fixtures/golden/ plus src/core/palettes.json. Needs exiftool on
the PATH (the Python library shells out to it). Run once; the outputs are committed.

    scripts/goldens.py ../dji-thermal
"""

import argparse
import hashlib
import io
import json
import sys
from pathlib import Path

import matplotlib
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = ROOT / "tests" / "fixtures"
GOLDEN = FIXTURES / "golden"
THERMAL = FIXTURES / "DJI_20260920110418_0005_T_wp06.JPG"
VISUAL = FIXTURES / "DJI_20260920110419_0005_V_wp06.JPG"

# same ids and order as the old viewer's /api/palettes
PALETTES = ["inferno", "viridis", "turbo", "coolwarm", "Spectral_r", "gray", "gray_r"]


def segments(jpeg: bytes) -> list[tuple[int, bytes]]:
    """(marker, whole segment) for every segment before the first SOS."""
    out, i = [], 2
    while jpeg[i + 1] != 0xDA:
        length = int.from_bytes(jpeg[i + 2 : i + 4], "big")
        out.append((jpeg[i + 1], jpeg[i : i + 2 + length]))
        i += 2 + length
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.strip().splitlines()[0])
    parser.add_argument("dji_thermal", type=Path, help="path to the dji-thermal repo")
    args = parser.parse_args()
    sys.path.insert(0, str(args.dji_thermal.resolve()))
    import thermal

    GOLDEN.mkdir(parents=True, exist_ok=True)

    raw = thermal.read_raw(THERMAL)
    temps = thermal.raw_to_celsius(raw)
    (GOLDEN / "thermal.f32").write_bytes(temps.astype("<f4").tobytes())

    params = thermal.read_params(THERMAL)
    s0 = thermal.nominal_scale(THERMAL, VISUAL)
    scale, dx, dy, score = thermal.fit_visual(temps, VISUAL, s0)
    aligned = thermal.visual_crop(VISUAL, scale, dx, dy, size=(2 * thermal.WIDTH, 2 * thermal.HEIGHT))
    Image.fromarray(aligned).convert("RGB").save(GOLDEN / "aligned_visual.png")

    # derived R-JPEG: a grayscale render of the temperatures as the visible picture
    span = float(temps.max() - temps.min())
    gray = ((temps - temps.min()) / span * 255).round().astype(np.uint8)
    render = Image.fromarray(gray).convert("RGB")
    render_buf = io.BytesIO()
    render.save(render_buf, "PNG")
    (GOLDEN / "derived_input.png").write_bytes(render_buf.getvalue())
    rjpeg = THERMAL.read_bytes()
    derived = thermal.derived_rjpeg(rjpeg, render)
    (GOLDEN / "derived.jpg").write_bytes(derived)

    src_exif = Image.open(THERMAL).getexif()
    exif_ifd, gps_ifd = src_exif.get_ifd(0x8769), src_exif.get_ifd(0x8825)
    meta = {
        "thermal": THERMAL.name,
        "visual": VISUAL.name,
        "width": thermal.WIDTH,
        "height": thermal.HEIGHT,
        "raw_sha256": hashlib.sha256(raw.tobytes()).hexdigest(),
        "temp_min_c": float(temps.min()),
        "temp_max_c": float(temps.max()),
        "temp_mean_c": float(temps.mean()),
        "params": params,
        "exif": {
            "make": src_exif.get(0x010F),
            "model": src_exif.get(0x0110),
            "date_time_original": exif_ifd.get(0x9003),
            "picture_size": list(Image.open(THERMAL).size),
            "visual_size": list(Image.open(VISUAL).size),
            "gps_latitude": [float(v) for v in gps_ifd.get(2, [])],
            "gps_latitude_ref": gps_ifd.get(1),
            "gps_longitude": [float(v) for v in gps_ifd.get(4, [])],
            "gps_longitude_ref": gps_ifd.get(3),
        },
        "nominal_scale": s0,
        "fit": {"scale": scale, "dx": dx, "dy": dy, "score": score, "scale_ratio": scale / s0},
        "derived": {
            "size": list(Image.open(io.BytesIO(derived)).size),
            # the thermal segments are copied byte for byte, so their hashes must match. several
            # APP3 segments carry the data, so each marker's segments are hashed in order as one blob
            "thermal_segments_sha256": {
                f"APP{marker - 0xE0}": hashlib.sha256(
                    b"".join(seg for m, seg in segments(rjpeg) if m == marker)
                ).hexdigest()
                for marker in (0xE3, 0xE4, 0xE5)
            },
            "segment_markers": [f"{marker:02X}" for marker, _ in segments(derived)],
        },
    }
    (GOLDEN / "meta.json").write_text(json.dumps(meta, indent=2) + "\n")

    luts = {}
    for name in PALETTES:
        rgba = matplotlib.colormaps[name](np.linspace(0, 1, 256))
        luts[name] = (rgba[:, :3] * 255).round().astype(int).tolist()
    (ROOT / "src" / "core" / "palettes.json").write_text(json.dumps(luts, separators=(",", ":")) + "\n")

    print(json.dumps({"nominal_scale": s0, "fit": meta["fit"], "params": params}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
