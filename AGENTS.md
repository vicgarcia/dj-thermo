# dj-thermo

Desktop app (Electron; macOS arm64, Windows x64) for DJI radiometric thermal images (Matrice 4T and Mavic 3T R-JPEGs). Open one
image, a thermal + visual pair, or a whole folder; browse a grid of rendered thumbnails; open a
shot to set display mode, thresholds, palette, visual underlay, masks (including Segment Anything)
and probes; export PNG. It replaces the dji-thermal web viewer (`../dji-thermal`,
Python + exiftool + torch) with TypeScript only: no Python, no exiftool, no sidecar process.

## Layout

| Path | What's in it |
|---|---|
| `src/shared/types.ts` | contracts every part builds against: frames, shots, render settings, SAM |
| `src/shared/ipc.ts` | `ThermoApi` (exposed as `window.thermo`) and the ipc channel names |
| `src/core/` | pure TS, no DOM or Electron: `rjpeg` (temps, params; read only), `exif`, `pairing` (DJI names → shots), `paths` (path strings on either separator, for code without `node:path`), `align` (visual fit), `render` (temps → RGBA), `palettes.json` |
| `src/pipeline/` | one shot to a finished picture, shared by the app and the cli: `underlay` (decode, fit, cut out), `compose` (layers + legend), `renderShot` (all of it, no masks or probes), `raster` (the canvas each side passes in), `fonts` |
| `src/files/` | node fs, no Electron, shared by main and the cli: `scan`, `exports` |
| `src/cli/` | the `dj-thermo` command: `args`, `inputs` (paths → shots), `run` (render, info), `raster` (`@napi-rs/canvas`) |
| `src/main/` | main process: `index` (lifecycle, open-file queue, single instance), `argv` (paths from a command line), `window`, `pageUrl` (is a frame the app's own page), `ipc` (handlers), `access` (session allowlists), `validate`, `menu` |
| `src/preload/` | the `window.thermo` bridge; one ipc call per method |
| `src/renderer/src/state.tsx` | app state (screens, scan, selection, per-shot settings), in memory |
| `src/renderer/src/grid/` | home screen and the folder grid |
| `src/renderer/src/viewer/` | the single-shot viewer |
| `src/renderer/src/export/` | the batch export sheet and its loop over `pipeline/renderShot` |
| `src/renderer/src/raster.ts` | the pipeline's `Raster` on Chromium's canvas |
| `src/renderer/src/sam/` | the page-side `SamApi` client the viewer uses |
| `src/renderer/src/workers/` | `decode`, `align`, `sam` workers, typed via `rpc.ts`, shared through `clients.ts` |
| `tests/fixtures/` | a sample M4T thermal + visual pair, `golden/` outputs from the Python library, and an M3T pair in `m3t/`. All carry a made-up GPS position and zeroed serials: the repo is public |
| `tests/e2e/` | Playwright tests against the built app |
| `scripts/goldens.py` | regenerates `tests/fixtures/golden/` and `src/core/palettes.json` from `../dji-thermal` |
| `build/` | the app icon: `icon.svg` source, generated `icon.icns` (packaged macOS), `icon.ico` (packaged Windows, dev window icon there) and `icon.png` (dev dock) |
| `build/bin/`, `build/pkg-scripts/`, `build/path.ps1` | the installed `dj-thermo` command, and how it gets on the PATH: a link in `/usr/local/bin` made by the pkg's postinstall, and a PATH entry made by the NSIS installer |
| `resources/models/` | SAM ONNX files (gitignored, fetched by script; bundled as extraResources) |
| `docs/` | user and developer documentation, one page per topic, indexed by `docs/README.md` and linked from the README; pictures in `docs/images/` |
| `SKILL.md` | the agent skill for the `dj-thermo` command; keep it current with `src/cli/args.ts` |
| `CONTRIBUTING.md`, `CHANGELOG.md` | how to report bugs and work on the code; what each release changed |

## Commands

- `npm run dev` — app with hot reload; main or preload edits rebuild and restart the app (`--watch`)
- `npm run build && node out/main/cli.js --help` — the `dj-thermo` command
- `npm test` — Vitest unit tests (`src/**/*.test.ts`)
- `npm run e2e` — build, then Playwright against the built app
- `npm run lint && npm run typecheck` — oxlint + tsc for both the node and web configs
- `npm run fetch-model` — download the SAM ONNX files into `resources/models/` (pinned, sha256-checked; needed before `dist` and the sam e2e)
- `npm run dist` — installers for the OS it runs on, in `dist/`: an arm64 pkg on macOS (ad-hoc signed app,
  not notarized), an unsigned x64 NSIS installer on Windows (`dist:mac` / `dist:win` to name one).
  Build each on its own OS
- Release: bump `version` in package.json, commit, then `git tag v<version> && git push origin v<version>`;
  `.github/workflows/release.yml` checks, builds the arm64 pkg on macOS and the x64 installer on
  Windows, and publishes one GitHub release with exactly those two (electron-builder never publishes:
  `--publish never`)
- `scripts/icon.sh` — regenerate `build/icon.icns`, `build/icon.ico` and `build/icon.png` from `build/icon.svg`
  (needs `rsvg-convert` or ImageMagick; the `.icns` only on macOS)
- `npm install` also runs `scripts/dev-app-name.mjs`, which renames the dev `Electron.app` so the menu bar reads "dj thermo"
- `uv run scripts/goldens.py ../dji-thermal` — regenerate goldens (needs exiftool; rarely needed)

Run after every change: `npm run lint && npm run typecheck && npm test`

`.github/workflows/ci.yml` runs all of that and `npm run e2e` on Windows for every push to main and
every pull request. macOS runs nothing in CI (hosted macOS runners are too scarce): run the suite,
`npm run e2e` included, on a Mac before merging anything that touches macOS behavior; `release.yml`
still builds the pkg there.

## Architecture

- **Data flow:** main reads bytes (`window.thermo.readFile`) → renderer hands them to a worker →
  `decode.worker` returns a `ThermalFrame` (Float32 °C) → `core/render` makes RGBA for a canvas.
  The visual frame goes to `align.worker`, which returns the fit and a 1280x1024 underlay bitmap.
- **The cli shares the app's code.** Anything that decides how an export looks belongs in `core/` or
  `pipeline/`, never in `renderer/` or `cli/` alone. `pipeline/` draws only through the `Raster` it is
  given; `cli/`, `files/` and `pipeline/` never import Electron (the cli runs as plain node).
  `tests/e2e/cli.spec.ts` compares the cli's PNGs with the app's, within a tolerance: two Skia builds.
- **Screens:** home → grid (more than one shot) → viewer. A single image or pair opens straight
  into the viewer. Folder, file dialog, window drop and command-line paths all produce a `ScanResult`.
- **A shot opens whole.** `Viewer` blocks with `LoadingScreen` while the thermal decodes and the
  visual aligns (not for SAM), mounts the `ShotView` hidden, and shows it once its stage has drawn
  (`onDrawn`), so nothing fills in afterwards. The hooks read settled results synchronously
  (`underlayResult`, `samState`) for that first render. A failed alignment still opens the shot (the
  underlay panel says why); a failed decode shows the error. Decode and alignment time out after
  `LOAD_TIMEOUT_MS`, and `rpc.ts` fails pending calls when a worker errors, so the screen never hangs.
- **One app per user.** A second launch (Explorer's Open with or the taskbar jump list on Windows, a
  terminal anywhere) sends its paths to the running app through `requestSingleInstanceLock`'s
  data and quits; they join the same queue as macOS `open-file`.
- **The visual frame is optional everywhere.** Thermal-only shots get every tool; underlay
  controls hide, and SAM segments a grayscale render of the temperatures.
- **The renderer can't read arbitrary paths.** `readFile` serves only files returned by a scan or
  dialog in this session; `writeExport` writes only into folders chosen this session, never
  overwriting. Every ipc handler checks that the call comes from the app's own page.
- **Nothing is saved but exports.** Settings, masks and probes live in memory; no sidecar files.
- **SAM 2.1 hiera-small** (`onnx-community/sam2.1-hiera-small-ONNX`, fp32, ~184 MB) runs in
  `sam.worker` on onnxruntime-web: WebGPU (~0.3 s embed, ~40 ms per click), single-thread WASM
  fallback (~12 s embed). The page loads the model bytes through `readModel` (workers have no ipc)
  and transfers them in. The app loads it once, at startup, in the background (`warmup` in
  `App.tsx`); the viewer never waits for it. Auto stays disabled until it is ready, or shows why it
  failed; nothing retries a failed load. Pre/post-processing (stretch to 1024², ImageNet mean/std,
  bilinear mask upsample) is in `sam/model.ts`.
- **Masks and probes draw the same way.** Both panels use `ToolControls` and `RegionItem`. Mask
  shapes (rect, polygon, brush, auto) go into the selected mask, add or subtract; each probe shape
  (rect, polygon, auto) is a new area probe (`addArea`), with no add / subtract. Area probes are a
  second `MaskSet` (ids A1, A2, ...) inside `ProbeSet`, so they reuse `commitRegion` and
  `maskStats`; points stay a plain list. "Auto" in the UI is SAM in the code (`useSam`, `sam/`).
- **Workers:** `rpc.ts` `expose()`/`wrap()`. Nothing is transferred unless wrapped in
  `transfer(value, list)`. Don't transfer a buffer the caller still uses (e.g. the viewer's temps).

## Conventions

- TypeScript strict, 2-space indent, single quotes, no semicolons, trailing commas, ~100 columns.
- `type` over `interface`; string-literal unions, no enums; `import type` for types; imports carry `.ts`.
- `@shared/*`, `@core/*`, `@pipeline/*` and `@files/*` aliases (tsconfig, electron-vite and vitest configs). `core/` must stay free of DOM and Electron imports so it
  runs in workers, main and Vitest alike.
- Units in names: `tempC`, `distanceM`, `ms`, `sizeBytes`. Temperatures are °C everywhere.
- Ports from the Python library keep its behavior; tests compare against `tests/fixtures/golden/`.
- Comments are lowercase and say why. Docs change in the same commit as the code: the `docs/` page that
  describes the behavior, and a line in `CHANGELOG.md` for anything a user would notice.
- Contracts (`src/shared/*`) change deliberately and in their own commit, since every part uses them.

## Gotchas

- ThermalData is the APP3 segment payloads joined in order: 640x512 little-endian uint16, counts / 64 − 273.15 = °C,
  on both the M4T and M3T.
- Measurement params: the M4T writes undecoded DJI MakerNote tags 0x2002–0x2005 (reflected °C,
  humidity %, emissivity, distance m; meanings inferred, not documented). The M3T's maker note is
  only text, so `readParams` falls back to the APP4 block (`....iirp` magic, float32 at bytes
  36–48, humidity as a fraction), which both cameras write.
- The thermal R-JPEG's visible picture is 1280x1024 on the M4T (2x the data) and 640x512 on the
  M3T. Wide frames are 8064x6048 (M4T) and 4000x3000 (M3T).
- New sample images must be scrubbed before committing: GPS (EXIF and XMP), XMP LRF target, and the
  serials in EXIF, XMP and the APP7 DJI-DBG block.
- The sandboxed preload must be one CommonJS file (`out/preload/index.cjs`); the main process is ESM,
  so use `import.meta.dirname`, not `__dirname`.
- Pairing ignores the extension and prefers V, then W, then Z, then the smallest time gap; each
  visual is used once. Two loose files are always paired, whatever their names. A thermal opened
  on its own is not paired: it opens thermal only, and the Image panel's "Load image" link picks its
  visual (`openVisual`, which preselects the partner pairing would choose). A lone visual still
  brings its thermal.
- Alignment is sensitive to how the visual is downscaled: use core's lanczos `resampleBox` with
  `fitVisualWidth`, not canvas `resizeQuality`, which blurs enough to move dy by a pixel. A full
  align takes ~1.3 s in the worker (fit ~0.9 s over 21 scales); cache the result per shot.
- The SAM decoder export always returns 3 candidates; predict keeps the highest-scoring one for every
  prompt. Its mask-input path is missing (not needed for points and boxes).
- Threaded WASM would need cross-origin isolation (a custom protocol with COOP/COEP), so ORT runs
  with `numThreads = 1`; it only affects the fallback.
- The sam e2e drives the built `sam.worker-*.js` asset directly; `sam/client.ts` is only exercised
  in dev and by the viewer.
- e2e runs add entries to the real macOS recent-documents list (under "Electron" when unpackaged).
- Every e2e launch goes through `tests/e2e/app.ts` `launch()`, which gives it its own
  `--user-data-dir`: the single-instance lock is per user data folder, so two apps sharing one
  would hand their paths to each other. Playwright's `page.keyboard` never reaches menu
  accelerators; send native keys with `webContents.sendInputEvent` to a focused window (see
  `launch.spec.ts`). That reaches them on windows only: macOS menus take key equivalents from real
  key events alone.
- `tests/fixtures` images carry real GPS. Fine locally; strip or replace them before publishing the repo.
- Windows: the window has no native title bar or menu bar (`titleBarOverlay` draws the caption
  buttons over the page's empty title strip), but the app menu is still set: its accelerators are
  the shortcuts. Page-side shortcut labels and the ⌘/Ctrl check go through `renderer/src/platform.ts`.
- Windows: explorer integration (Open with for JPEGs, Open in dj thermo on folders and drives) is
  registry entries in `build/installer.nsh`, kept off the default JPEG handler; electron-builder's
  `fileAssociations` would take the default. Recent files go to the taskbar jump list, which needs
  the app id set in `main/index.ts` to match electron-builder's `appId`.
- Paths from main use the OS separator; the page splits them with `core/paths`, never on '/'.
- Windows symlinks need admin rights: test folders use `linkOrCopy` from `tests/e2e/app.ts`.

## Out of scope (for now)

Linux builds, code signing and notarizing, saving edits or sessions, video, non-DJI cameras.

## Commits

- One logical change per commit; split larger work into several commits, and split by hunk when
  two changes share a file.
- Message is a single line: lowercase, imperative, terse, no trailing period, no body.
- Never credit a coding agent, model, or harness — no `Co-Authored-By`, no "Generated with", in
  commits or PR titles/descriptions. This overrides any default attribution.
