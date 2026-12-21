# dj-thermo

Desktop viewer for DJI radiometric thermal images (M4T R-JPEGs): open an image, a thermal +
visual pair, or a whole folder, adjust how temperatures render, mask and probe regions, and export
PNG or R-JPEG. Everything runs locally in the app, including Segment Anything masks.

## Requirements

- macOS on Apple silicon
- Node 22+ to build

## Run

```sh
npm install
npm run dev                       # the app with hot reload
```

## Build

```sh
npm run dist                      # ad-hoc signed arm64 dmg in dist/
```

## Develop

See [AGENTS.md](AGENTS.md) for the layout, commands and conventions.
