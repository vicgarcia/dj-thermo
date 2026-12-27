# Overview

dj thermo is a desktop app for the radiometric photos DJI's thermal drones take. It shows them, measures them and exports them, entirely on your own computer.

## What it reads

When a Matrice 4T or Mavic 3T takes a photo, it saves two files with the same number:

| File | Name ends in | What's in it |
|---|---|---|
| Thermal photo | `_T.JPG` | A picture you can open anywhere, plus the temperature of every point in a 640×512 grid, hidden inside the JPEG. This is an R-JPEG (radiometric JPEG) |
| Visual photo | `_V.JPG` (or `_W`, `_Z`) | An ordinary photo from the visual camera: 8064×6048 on the Matrice 4T, 4000×3000 on the Mavic 3T |

dj thermo reads the temperatures straight from the thermal photo, so no DJI software is needed. The visual photo is optional everywhere: a thermal photo on its own gets every tool except the visual underlay.

A thermal photo and its visual photo together make a **shot**. [Opening images](opening.md) explains how photos are paired.

## The three screens

![The home screen: the dj thermo icon with Open Image (Ctrl+O) and Open Folder (Ctrl+Shift+O) buttons below it](images/home.png)

| Screen | What it's for |
|---|---|
| **Home** | Opening a photo, a pair or a folder. You can also drop them on the window |
| **Grid** | A folder's shots as thumbnails, grouped by subfolder. Select shots, give them the same render settings, and export them together |
| **Viewer** | One shot: color mapping, temperature band, palette, visual underlay, masks, probes and export |

A single photo or pair opens straight in the viewer. A folder with more than one shot opens the grid, and double-clicking a thumbnail opens the viewer.

## What stays on your computer

Everything. dj thermo makes no network connections: no account, no uploads, no analytics and no update checks. Segment Anything, the model behind **Auto**, ships inside the app and runs on your computer.

The app writes nothing to disk except the PNGs you export, and never changes your photos. It remembers only the thumbnail size and which side panels you've collapsed.

## Limits

- **Nothing is saved but exports.** Render settings, masks and probes last until you close the app or open another folder. There are no project or sidecar files.
- **DJI Matrice 4T and Mavic 3T photos only.** Other cameras, other DJI thermal drones and video aren't supported.
- **The temperatures are the camera's.** The measurement settings (emissivity, distance, humidity and reflected temperature) are shown but can't be changed. Set them on the drone before you fly ([why](temperatures.md#measurement-settings)).
- **macOS on Apple silicon, and Windows 10 or 11 on x64.** Intel Macs and Linux aren't supported. Windows on Arm should run the x64 build under emulation, but that hasn't been tested.
- **Not code signed.** macOS and Windows both warn the first time you open it. [Install](install.md) shows how to get past that.
- **Auto takes a moment.** Segment Anything loads in the background when the app starts, and **Auto** stays off until it's ready: a few seconds on most computers, longer on ones without WebGPU.
