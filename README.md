# dj-thermo

Desktop viewer for DJI radiometric thermal images (Matrice 4T and Mavic 3T R-JPEGs): open an image, a thermal +
visual pair, or a whole folder, adjust how temperatures render, mask and probe regions, and export
PNG or R-JPEG. Everything runs locally in the app, including Segment Anything masks.

## Requirements

- macOS on Apple silicon, or Windows 10 / 11 (x64 or Arm)
- Node 22+ to build

## Install

Download from [Releases](https://github.com/vicgarcia/dj-thermo/releases).

**macOS:** open the dmg and drag dj thermo to Applications. The app isn't notarized, so the first
launch is blocked: open System Settings → Privacy & Security and click Open Anyway.

**Windows:** run `dj-thermo-<version>-x64-setup.exe` (or `-arm64-setup.exe` on an Arm PC). It
installs for your user without admin rights; choose "for all users" or another folder in the
installer if you like. The installer isn't code signed, so SmartScreen may stop it: click More
info → Run anyway. Once installed, JPEGs offer dj thermo under Open with (your default image viewer
is left alone), and right-clicking a folder or drive, such as a drone's SD card, offers Open in
dj thermo (on Windows 11, under Show more options).

## Run

```sh
npm install
npm run dev                       # the app with hot reload
```

## Build

```sh
npm run fetch-model               # the SAM model, once
npm run dist                      # installers for this OS in dist/: the arm64 dmg on macOS,
                                  # x64 and arm64 setup.exe files on Windows
```

Pushing a `v*` tag that matches package.json's version builds the dmg on macOS and the Windows
installers on Windows, on GitHub Actions, and publishes them together as a release.

## Develop

See [AGENTS.md](AGENTS.md) for the layout, commands and conventions.
