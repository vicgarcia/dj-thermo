# Changelog

## 1.2.0 (2026-12-27)

- **A command line.** `dj-thermo render` turns thermal photos, pairs and folders into PNGs with the app's modes, palettes, bands and visual underlay, and `dj-thermo info` reports their temperatures. Both print JSON for scripts. Installing the app installs the command.
- **macOS installs from a pkg instead of a dmg**, so the command can be set up with the app. It installs over a copy dragged from an earlier dmg.
- **A skill for AI agents.** `SKILL.md` teaches Claude Code, Pi and similar agents to use the command.
- **Exports are PNG only.** R-JPEG export is gone, from the viewer and from batch export. Export a PNG for the picture, and keep the original thermal photos for the temperatures. This also ends batch R-JPEG exports failing for Mavic 3T shots.

## 1.1.0 (2026-12-24)

dj thermo now runs on Windows.

- **Windows 10 and 11 (x64).** An installer that needs no admin rights for a single user, **Open with** for JPEGs, **Open in dj thermo** on folders and drives, and recent files in the taskbar jump list. The window has native caption buttons and no menu bar.
- **One app at a time.** Opening photos from Finder, Explorer or a terminal while dj thermo runs sends them to the open window instead of starting another copy.
- **Shots open whole.** A loading screen shows while a shot decodes and aligns, then the finished editor appears at once. A failed alignment or a damaged photo clears the screen and says why.
- **Auto loads at startup.** Segment Anything loads in the background from launch. **Auto** stays disabled until it's ready, or says why it couldn't load.
- Export names are now valid on Windows, and on SD cards and other Windows-formatted drives used from a Mac.
- Each release has two installers: the macOS dmg and the Windows setup.exe.

## 1.0.0 (2026-12-21)

The first release, for macOS on Apple silicon.

- Open a thermal photo, a thermal and visual pair, or a whole folder, from the home screen, the menu, a drop, or Finder.
- Pairs photos by the drone's names, and shows a folder as a grid of thumbnails grouped by subfolder.
- Batch settings and batch export for a selection or a whole folder.
- A viewer with absolute, equalized and isotherm modes, seven palettes, a temperature band with a histogram, and out-of-band styles.
- The visual photo aligned under the thermal image automatically.
- Masks and probes drawn with rectangles, polygons, a brush, or Auto (Segment Anything 2.1, on WebGPU or WASM).
- PNG and R-JPEG export, with probes and a legend.
- DJI Matrice 4T and Mavic 3T photos.
