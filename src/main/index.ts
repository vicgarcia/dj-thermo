// main process: the window, native dialogs and every file read and write. the renderer reaches
// these only through the ThermoApi bridge in preload (see shared/ipc.ts).
//
// owner: workstream D. this is a basic working version (window, dialogs, naive file listing) so the
// UI can run; D adds pairing, recursive scans, menus, exports and hardening.

import { readdir, readFile, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { IPC } from '@shared/ipc.ts'
import type { ImageEntry, ScanResult } from '@shared/types.ts'

const JPEG = /\.jpe?g$/i

async function entry(path: string): Promise<ImageEntry> {
  const info = await stat(path)
  const name = basename(path)
  const kind = /_T[^/]*\.jpe?g$/i.test(name) ? 'thermal' : null
  return { path, name, kind, sizeBytes: info.size, mtimeMs: info.mtimeMs }
}

// stub scan: every JPEG is its own thermal-only shot (D replaces this with core/pairing)
async function naiveScan(paths: string[]): Promise<ScanResult> {
  const files: string[] = []
  for (const path of paths) {
    if ((await stat(path)).isDirectory()) {
      for (const name of await readdir(path)) if (/_T.*\.jpe?g$/i.test(name)) files.push(join(path, name))
    } else if (JPEG.test(path)) {
      files.push(path)
    }
  }
  files.sort()
  const shots = await Promise.all(
    files.map(async (path) => ({ id: path, thermal: await entry(path), visual: null })),
  )
  return { root: paths.length === 1 ? paths[0] : dirname(paths[0] ?? ''), shots, unpaired: [] }
}

function modelsDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'models') : join(app.getAppPath(), 'resources', 'models')
}

function registerIpc(window: BrowserWindow): void {
  ipcMain.handle(IPC.openImages, async () => {
    const result = await dialog.showOpenDialog(window, {
      title: 'Open thermal image (and optional visual)',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'JPEG', extensions: ['jpg', 'jpeg', 'JPG'] }],
    })
    return result.canceled ? null : naiveScan(result.filePaths)
  })
  ipcMain.handle(IPC.openFolder, async () => {
    const result = await dialog.showOpenDialog(window, { title: 'Open folder', properties: ['openDirectory'] })
    return result.canceled ? null : naiveScan(result.filePaths)
  })
  ipcMain.handle(IPC.scanPaths, (_event, paths: string[]) => naiveScan(paths))
  ipcMain.handle(IPC.readFile, (_event, path: string) => readFile(path))
  ipcMain.handle(IPC.readModel, (_event, name: string) => readFile(join(modelsDir(), basename(name))))
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#111111',
    titleBarStyle: 'hiddenInset',
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  if (process.env.ELECTRON_RENDERER_URL) window.loadURL(process.env.ELECTRON_RENDERER_URL)
  else window.loadFile(join(import.meta.dirname, '../renderer/index.html'))
  return window
}

// image or folder paths on the command line (dj-thermo <paths...>); flags are skipped
function argvPaths(): string[] {
  const args = process.argv.slice(app.isPackaged ? 1 : 2)
  return args.filter((arg) => !arg.startsWith('-') && !arg.endsWith('.js') && arg !== '.')
}

app.whenReady().then(() => {
  const window = createWindow()
  registerIpc(window)
  const paths = argvPaths()
  if (paths.length) {
    window.webContents.once('did-finish-load', async () => {
      window.webContents.send(IPC.opened, await naiveScan(paths))
    })
  }
})

app.on('window-all-closed', () => app.quit())
