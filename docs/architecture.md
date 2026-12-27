# Architecture

This is how dj thermo is built, for anyone changing the code. [AGENTS.md](../AGENTS.md) has the file-by-file layout, the commands, the conventions and the pitfalls.

dj thermo is an Electron app written in TypeScript only: React for the page, Web Workers for the heavy work, and onnxruntime-web for Segment Anything. It reads DJI's file formats itself, with no exiftool, Python or other helper process. It started as a port of an earlier Python web viewer, and the parts that compute temperatures, colors, alignment and exports are tested against that library's outputs (`tests/fixtures/golden/`).

## Processes

```
main process (Node)                        files, dialogs, menu, single-instance lock
|  ipc: window.thermo, checked on every call
+-- renderer (the page, React)             screens, state, canvases
    +-- decode.worker                      R-JPEG bytes -> temperatures
    +-- align.worker                       visual photo -> fit and underlay bitmap
    +-- sam.worker                         Segment Anything on WebGPU or WASM
```

The page is sandboxed and can't touch the file system. It asks the main process for everything through `window.thermo`, which the preload script exposes with one ipc call per method. The workers can't make ipc calls, so the page reads bytes for them and transfers them in.

## Code

| Folder | What's in it |
|---|---|
| `src/core/` | Pure TypeScript with no DOM or Electron, so it runs in workers, the main process and unit tests alike: R-JPEG reading, EXIF, DJI name pairing, alignment, rendering temperatures to colors, and path strings |
| `src/pipeline/` | A shot to a finished picture: aligning the visual photo, composing the layers and the legend. Shared by the app and the command line, each passing in its own canvas (`Raster`) |
| `src/files/` | Folder scans and export writes, on Node's file system with no Electron; also shared |
| `src/cli/` | The `dj-thermo` command: arguments, output, and a canvas for Node |
| `src/main/` | The main process: app lifecycle and the open-file queue, the window, the menu, ipc handlers, and the allowlists that limit what the page may read and write |
| `src/preload/` | The `window.thermo` bridge |
| `src/renderer/src/` | The page: app state, the home screen and grid, the viewer, batch export, the SAM client and the workers |
| `src/shared/` | The contracts every part builds against: frames, shots, render settings, SAM, and the ipc API |

## Opening a shot

1. **Scan.** Whatever was opened (a dialog, a drop, Finder or Explorer, a command line) becomes a list of paths. `files/scan` walks folders, pairs photos by name with `core/pairing`, and returns the shots.
2. **Decode.** The page asks main for the thermal photo's bytes and hands them to `decode.worker`, which joins the JPEG's APP3 segments into the 640×512 temperature grid (`core/rjpeg`) and reads the measurement settings.
3. **Align.** If there's a visual photo, `align.worker` downscales it, finds the scale and offset where its edges best match the thermal image's (`pipeline/underlay` and `core/align`, with an FFT correlation over 21 scales), and returns the fit and a 1280×1024 underlay bitmap. The result is cached per shot.
4. **Show.** The viewer keeps a loading screen up through both steps, mounts the editor hidden, and reveals it once its canvases have drawn, so nothing appears piece by piece. Decoding and alignment time out after a minute, and a worker that crashes fails its pending calls, so the loading screen always clears.
5. **Render.** `core/render` maps temperatures to colors for the current mode, band and palette, and the stage layers the underlay, the thermal image, masks, probes and the legend.

Exports reuse the same composition in an offscreen canvas and encode it as a PNG. The app never writes temperature data: the original thermal photos are only read.

## The command line

`dj-thermo` ([Command line](command-line.md)) is `out/main/cli.js`, built beside the main process but never importing Electron, so it runs in plain Node or in the app's own Electron with `ELECTRON_RUN_AS_NODE=1`, with no window. Batch export and the command both call `pipeline/renderShot`. The app gives it Chromium's canvas and its workers; the command gives it `@napi-rs/canvas`, the project's only native dependency. Both canvases are Skia but not the same build, so underlays differ by a few levels out of 255 and legend text by its edges; the thermal colors are identical. `tests/e2e/cli.spec.ts` holds the two together.

## Segment Anything

The model is SAM 2.1 hiera-small in ONNX form, about 184 MB, fetched by `npm run fetch-model` (pinned and checksummed) and bundled with the installers. The page loads it once at startup, in the background, and transfers it to `sam.worker`. The viewer never waits for it: **Auto** stays disabled until it's ready, and a failed load isn't retried.

The worker embeds each image once (the slow encoder) and then runs the decoder per click. It uses WebGPU when the system offers it, otherwise single-threaded WASM. Threaded WASM would need cross-origin isolation, which the app's page doesn't have.

## Security

The page is treated as untrusted, so a bug in it can't reach arbitrary files:

- Every ipc handler checks that the call comes from the app's own page.
- `readFile` serves only files that a scan or a dialog returned in this session.
- `writeExport` writes only into folders chosen in this session, and never overwrites.
- The page's content security policy allows no network connections.

## Platforms

One codebase builds for macOS (arm64) and Windows (x64); each installer is built on its own OS.

| | macOS | Windows |
|---|---|---|
| Window | Inset traffic lights over the page | No title bar or menu bar; `titleBarOverlay` draws the caption buttons |
| Menu | The menu bar | Hidden, but set, so its accelerators are the app's shortcuts |
| Opening files from outside | `open-file` events, from Finder and the Dock | A second launch hands its paths to the running app and quits |
| Recent files | **File → Open Recent** | The taskbar jump list |
| Installer | An unsigned pkg around an ad-hoc signed app | An unsigned NSIS installer, with Explorer entries in `build/installer.nsh` |
| The `dj-thermo` command | The pkg links `/usr/local/bin/dj-thermo` to it (`build/pkg-scripts/postinstall`) | The installer adds its folder to the PATH (`build/path.ps1`) |

Page-side differences, such as shortcut labels, go through `renderer/src/platform.ts`.

## Tests and releases

- `npm test`: Vitest unit tests next to the code, many comparing against the golden outputs.
- `npm run e2e`: Playwright against the built app, including real alignment, exports that keep their temperatures, and Segment Anything on WebGPU and WASM.
- CI (`.github/workflows/ci.yml`) runs lint, types, unit tests and e2e on Windows for every pull request and every push to main. macOS isn't covered by CI, so run the suite on a Mac before merging anything that touches macOS behavior.
- Pushing a `v<version>` tag runs `.github/workflows/release.yml`, which builds the pkg on macOS and the installer on Windows, installs each and runs the command, and publishes them as one release.
