# dj-thermo

Desktop viewer for DJI radiometric thermal images (Matrice 4T and Mavic 3T R-JPEGs): open an image, a thermal +
visual pair, or a whole folder, adjust how temperatures render, mask and probe regions, and export
PNG or R-JPEG. Everything runs locally in the app, including Segment Anything masks.

## Requirements

- macOS on Apple silicon
- Node 22+ to build

## Install

Download the dmg from [Releases](https://github.com/vicgarcia/dj-thermo/releases) and drag
dj thermo to Applications. The app isn't notarized, so the first launch is blocked: open
System Settings → Privacy & Security and click Open Anyway.

## Run

```sh
npm install
npm run dev                       # the app with hot reload
```

## Build

```sh
npm run fetch-model               # the SAM model, once
npm run dist                      # ad-hoc signed arm64 dmg in dist/
```

Pushing a `v*` tag that matches package.json's version builds the dmg on GitHub Actions and
publishes it as a release.

## Develop

See [AGENTS.md](AGENTS.md) for the layout, commands and conventions.
