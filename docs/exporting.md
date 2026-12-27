# Exporting

dj thermo exports PNG pictures: the shot as you see it, with the visual underlay, the thermal colors, probes and the legend. Use them in reports, or anywhere a picture is needed. Exports are the only files dj thermo writes.

An export is a picture, not a measurement: the temperatures stay in your original thermal photos, which dj thermo never changes. Open the original again to take new readings.

## One shot

In the viewer, click **Save PNG** in the Export panel, or press ⌘E (Ctrl+E on Windows). A save dialog opens in the folder you last exported to (at first, your Pictures folder) with a name filled in, and your system asks before replacing a file.

The export matches the screen:

- **The visual underlay**, at the thermal opacity you set, if the underlay is on and aligned.
- **The thermal colors**: mode, band, palette and out-of-band style. Applied masks shape the colors as they do on screen, but their tints aren't drawn.
- **Probes**, with their labels and readings, if **Show probes** is on.
- **The legend**, if it's on.

![An exported PNG: a roof in the Spectral palette over the visual photo, with an area probe labelled rooftop, two point probes, and the legend](images/export.jpg)

A PNG is 1280×1024 with the underlay, or 640×512, the temperature grid's size, without it.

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

For example, `DJI_20260906112646_0004_T_equalized_overlay_Spectral_r_29.2-65.5.png` is an equalized Spectral render over the visual photo, banded from 29.2 to 65.5 °C.

## Batch export

In the grid, **Export** in the side panel (or ⌘E) exports the selected shots, or every shot when none are selected:

1. Click **Choose Folder…** and pick where the files go.
2. Watch the progress. **Stop** (or Esc) ends it after the current shot.
3. Read the summary: how many files were written, which shots failed and why, and which went out without their visual underlay and why.

![Batch export, top to bottom: the sheet for 2 selected shots with Cancel and Choose Folder…, its progress at 1 of 2 with a Stop button, and the summary reading 2 exported, with Show in Explorer and Done](images/batch-export.png)

Each shot uses its own render settings: the ones set in the viewer, or applied with [Batch settings](opening.md#batch-settings). The visual photo is aligned again for each shot. Masks and probes are left out of batch exports, and an automatic band covers each whole photo; export a shot from the viewer to include them.

A batch never overwrites anything: if a name is taken, the new file gets ` (2)`, ` (3)` and so on.

## What's in the file

A PNG carries the picture and nothing else: no location, no date, no camera details and no temperature data. It's safe to share where a photo's location shouldn't travel with it.
