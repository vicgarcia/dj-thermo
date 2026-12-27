# Exporting

dj thermo saves two kinds of file:

| Format | What it is | Use it for |
|---|---|---|
| **PNG** | The picture as you see it: the visual underlay, the thermal colors, probes and the legend | Reports, sharing, anything that only needs the picture |
| **R-JPEG** | The same picture as a JPEG, with the original temperature data still inside | Opening the result again in dj thermo, or in other tools that read DJI R-JPEGs |

Exports are the only files dj thermo writes.

## One shot

In the viewer, the Export panel has **Save PNG** (⌘E, Ctrl+E on Windows) and **Save R-JPEG**. A save dialog opens in the folder you last exported to (at first, your Pictures folder) with a name filled in, and your system asks before replacing a file.

The export matches the screen:

- **The visual underlay**, at the thermal opacity you set, if the underlay is on and aligned.
- **The thermal colors**: mode, band, palette and out-of-band style. Applied masks shape the colors as they do on screen, but their tints aren't drawn.
- **Probes**, with their labels and readings, if **Show probes** is on.
- **The legend**, if it's on.

![An exported PNG: a roof in the Spectral palette over the visual photo, with an area probe labelled rooftop, two point probes, and the legend](images/export.jpg)

A PNG is 1280×1024 with the underlay, or 640×512, the temperature grid's size, without it. An R-JPEG is always the size of the original thermal photo's picture: 1280×1024 from a Matrice 4T, 640×512 from a Mavic 3T.

## File names

Exports are named after the thermal photo and the settings that made them:

```
<photo>[_equalized | _iso<step>][_overlay]_<palette>_<lower>-<upper>.png
```

| Part | Meaning |
|---|---|
| `_equalized`, `_iso1` | The mode, when it isn't Absolute. Isotherms carry their step in °C |
| `_overlay` | The visual underlay is in the picture |
| `_<palette>` | The palette: `inferno`, `viridis`, `turbo`, `coolwarm`, `Spectral_r`, `gray` (White Hot) or `gray_r` (Black Hot) |
| `_<lower>-<upper>` | The band in °C, to one decimal |

For example, `DJI_20260906112646_0004_T_equalized_overlay_Spectral_r_29.2-65.5.png` is an equalized Spectral render over the visual photo, banded from 29.2 to 65.5 °C. R-JPEGs end in `.JPG`.

## Batch export

In the grid, **Export** in the side panel (or ⌘E) exports the selected shots, or every shot when none are selected:

1. Choose **PNG** or **R-JPEG**.
2. Click **Choose Folder…** and pick where the files go.
3. Watch the progress. **Stop** (or Esc) ends it after the current shot.
4. Read the summary: how many files were written, which shots failed and why, and which went out without their visual underlay and why.

Each shot uses its own render settings: the ones set in the viewer, or applied with [Batch settings](opening.md#batch-settings). The visual photo is aligned again for each shot. Masks and probes are left out of batch exports, and an automatic band covers each whole photo; export a shot from the viewer to include them.

A batch never overwrites anything: if a name is taken, the new file gets ` (2)`, ` (3)` and so on.

## What an R-JPEG keeps

An exported R-JPEG holds a new picture and only what the temperatures need:

| Kept | Dropped |
|---|---|
| The temperature data and the measurement settings, byte for byte | The drone's flight, gimbal and laser rangefinder data (XMP) |
| The camera make and model, and when the photo was taken | Serial numbers |
| **The GPS position** | Thumbnails and preview images, and DJI's debug data |

dj thermo reads an exported R-JPEG exactly like the original, with the same temperatures. DJI's own apps may not accept it.

A PNG carries no metadata at all: no location, no date and no camera details. Share PNGs when a photo's location shouldn't travel with it.
