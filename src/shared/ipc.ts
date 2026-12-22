// the bridge between the renderer and the main process. preload exposes ThermoApi as
// window.thermo; main registers one ipcMain.handle per channel. the renderer never touches the
// file system directly.

import type { ImageEntry, ScanResult } from './types.ts'

// the OS the app runs on, as node names it; the renderer uses it for shortcut labels and
// platform-specific styling
export type Platform = 'darwin' | 'win32' | 'linux'

// app menu items and shortcuts that the renderer acts on (⌘ on macOS, Ctrl elsewhere)
export type MenuCommand =
  | 'open-images' // ⌘O
  | 'open-folder' // ⇧⌘O
  | 'export' // ⌘E: export the current image, or the grid selection
  | 'show-grid' // ⌘G: back to the grid from the viewer
  | 'next' // ⌘→
  | 'prev' // ⌘←

export type ThermoApi = {
  readonly platform: Platform

  // file dialog for one thermal image or a thermal + visual pair. a lone thermal opens thermal only
  // (see openVisual); a lone visual (_V/_W/_Z) brings its thermal from the same folder; two files
  // are paired whatever their names.
  // when nothing usable is found, main shows a native warning and the result has no shots. null
  // when cancelled
  openImages(): Promise<ScanResult | null>
  // folder dialog; scans subfolders too. null when cancelled
  openFolder(): Promise<ScanResult | null>
  // files and/or folders, e.g. dropped on the window. folders are scanned like openFolder, loose
  // files are handled like openImages
  scanPaths(paths: string[]): Promise<ScanResult>
  // file dialog for the visual frame of an open thermal image. starts in the thermal's folder with
  // its likely partner preselected; the picked file becomes readable. null when cancelled
  openVisual(thermalPath: string): Promise<ImageEntry | null>
  // absolute path of a dropped File (Electron removed File.path; this wraps webUtils)
  pathForFile(file: File): string

  readFile(path: string): Promise<Uint8Array>
  // a file from the bundled model folder (resources/models in dev, Resources/models when packaged)
  readModel(name: string): Promise<Uint8Array>

  // save dialog for one exported image; returns the written path, or null when cancelled
  saveImage(suggestedName: string, bytes: Uint8Array): Promise<string | null>
  // folder dialog for a batch export; null when cancelled
  chooseExportFolder(): Promise<string | null>
  // writes into a folder returned by chooseExportFolder in this session (anything else is refused).
  // never overwrites: a taken name gets " (2)", " (3)", ... returns the written path
  writeExport(folder: string, name: string, bytes: Uint8Array): Promise<string>
  // reveals a file the session knows in Finder or Explorer
  showInFolder(path: string): Promise<void>

  // returns an unsubscribe function
  onMenu(callback: (command: MenuCommand) => void): () => void
  // main opened something on its own: paths on the command line, files dropped on the Dock icon
  // (macOS open-file), or files opened while the app was running (a second launch's command line,
  // e.g. Open with on windows). returns an unsubscribe function
  onOpened(callback: (scan: ScanResult) => void): () => void
}

// ipc channel names, one per ThermoApi method that crosses the bridge
export const IPC = {
  openImages: 'thermo:open-images',
  openFolder: 'thermo:open-folder',
  scanPaths: 'thermo:scan-paths',
  openVisual: 'thermo:open-visual',
  readFile: 'thermo:read-file',
  readModel: 'thermo:read-model',
  saveImage: 'thermo:save-image',
  chooseExportFolder: 'thermo:choose-export-folder',
  writeExport: 'thermo:write-export',
  showInFolder: 'thermo:show-in-folder',
  menu: 'thermo:menu',
  opened: 'thermo:opened',
} as const
