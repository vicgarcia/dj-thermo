// one ipcMain.handle per ThermoApi method. every handler checks that the call comes from the app's
// own page and validates its arguments before touching the file system.

import { readFile, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  shell,
  type IpcMainInvokeEvent,
  type OpenDialogOptions,
} from 'electron'
import { IPC } from '@shared/ipc.ts'
import type { ScanResult } from '@shared/types.ts'
import { allowExportFolder, allowRead, allowScan, canExportTo, canRead, canReveal, noteWritten } from './access.ts'
import { sanitizeName, writeUnique } from '@files/exports.ts'
import { findPartner, type ScanOutcome, scanPaths, toEntry } from '@files/scan.ts'
import { absolutePath, bytes, MAX_NAME, pathList, text } from './validate.ts'
import { isAppUrl } from './window.ts'

// readFile refuses anything bigger; real R-JPEGs and visual frames are a few to ~20 MB
const MAX_READ_BYTES = 256 * 1024 * 1024

// a scan the renderer will see: its files become readable, it goes into Open Recent, and when
// nothing usable came of it the user is told why (the result itself stays a plain ScanResult)
export function deliver(
  outcome: ScanOutcome,
  recent: string[],
  window: BrowserWindow | null,
): ScanResult {
  allowScan(outcome.scan)
  if (outcome.scan.shots.length) for (const path of recent) app.addRecentDocument(path)
  if (outcome.message) {
    const options = {
      type: 'warning' as const,
      message: outcome.scan.shots.length ? 'Some images were left out' : 'Nothing to open',
      detail: outcome.message,
    }
    // not awaited: the sheet can stay up while the renderer gets its result
    void (window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options))
  }
  return outcome.scan
}

function modelsDir(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'models')
    : // the main bundle is out/main/index.js; getAppPath() is out/main when launched as
      // `electron out/main/index.js`, so resolve from the bundle instead
      join(import.meta.dirname, '..', '..', 'resources', 'models')
}

async function open(window: BrowserWindow | null, options: OpenDialogOptions): Promise<string[]> {
  const result = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options)
  return result.canceled ? [] : result.filePaths
}

let lastExportDir: string | null = null

function handle(channel: string, fn: (window: BrowserWindow | null, ...args: unknown[]) => unknown) {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
    const url = event.senderFrame?.url ?? ''
    if (!isAppUrl(url)) throw new Error(`${channel}: refused for ${url || 'an unknown frame'}`)
    return fn(BrowserWindow.fromWebContents(event.sender), ...args)
  })
}

export function registerIpc(): void {
  handle(IPC.openImages, async (window) => {
    const paths = await open(window, {
      title: 'Open a thermal image, or a thermal and visual pair',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'JPEG images', extensions: ['jpg', 'jpeg', 'JPG', 'JPEG'] }],
    })
    return paths.length ? deliver(await scanPaths(paths), paths, window) : null
  })

  handle(IPC.openFolder, async (window) => {
    const paths = await open(window, { title: 'Open a folder', properties: ['openDirectory'] })
    return paths.length ? deliver(await scanPaths(paths), paths, window) : null
  })

  handle(IPC.scanPaths, async (window, paths) => {
    const list = pathList(paths, 'scanPaths')
    return deliver(await scanPaths(list), list, window)
  })

  handle(IPC.openVisual, async (window, value) => {
    const thermalPath = absolutePath(value, 'openVisual')
    if (!canRead(thermalPath)) throw new Error(`openVisual: ${basename(thermalPath)} was not opened in this session`)
    const thermal = await toEntry(thermalPath)
    const partner = thermal && (await findPartner(thermal))
    const [path] = await open(window, {
      title: `Choose the visual image for ${basename(thermalPath)}`,
      buttonLabel: 'Load Visual',
      defaultPath: partner?.path ?? dirname(thermalPath),
      properties: ['openFile'],
      filters: [{ name: 'JPEG images', extensions: ['jpg', 'jpeg', 'JPG', 'JPEG'] }],
    })
    if (!path) return null
    if (path === thermalPath) throw new Error('That is the thermal image itself. Choose its visual image.')
    const visual = await toEntry(path)
    if (!visual) throw new Error(`${basename(path)} could not be read`)
    allowRead(path)
    return { ...visual, kind: 'visual' }
  })

  handle(IPC.readFile, async (_window, value) => {
    const path = absolutePath(value, 'readFile')
    if (!canRead(path)) throw new Error(`readFile: ${basename(path)} was not opened in this session`)
    const info = await stat(path)
    if (!info.isFile() || info.size > MAX_READ_BYTES) throw new Error(`readFile: ${basename(path)} is not a readable image`)
    // a Buffer crosses ipc as a Uint8Array; no copy needed here
    return readFile(path)
  })

  handle(IPC.readModel, (_window, name) =>
    readFile(join(modelsDir(), basename(text(name, 'readModel', MAX_NAME)))),
  )

  handle(IPC.saveImage, async (window, suggested, data) => {
    const name = sanitizeName(text(suggested, 'saveImage', MAX_NAME))
    const content = bytes(data, 'saveImage')
    const options = {
      title: 'Export image',
      defaultPath: join(lastExportDir ?? app.getPath('pictures'), name),
    }
    const result = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return null
    // the user confirmed this exact path (and any overwrite) in the dialog
    await writeFile(result.filePath, content)
    lastExportDir = dirname(result.filePath)
    noteWritten(result.filePath)
    return result.filePath
  })

  handle(IPC.chooseExportFolder, async (window) => {
    const [folder] = await open(window, {
      title: 'Export to folder',
      buttonLabel: 'Export Here',
      defaultPath: lastExportDir ?? app.getPath('pictures'),
      properties: ['openDirectory', 'createDirectory'],
    })
    if (!folder) return null
    allowExportFolder(folder)
    lastExportDir = folder
    return folder
  })

  handle(IPC.writeExport, async (_window, folderValue, nameValue, data) => {
    const folder = absolutePath(folderValue, 'writeExport folder')
    const name = text(nameValue, 'writeExport name', MAX_NAME)
    const content = bytes(data, 'writeExport')
    if (!canExportTo(folder)) throw new Error('writeExport: choose the folder with chooseExportFolder first')
    const path = await writeUnique(folder, name, content)
    noteWritten(path)
    return path
  })

  handle(IPC.showInFolder, (_window, value) => {
    const path = absolutePath(value, 'showInFolder')
    if (!canReveal(path)) throw new Error(`showInFolder: ${basename(path)} is not known to this session`)
    shell.showItemInFolder(path)
  })
}
