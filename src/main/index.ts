// main process: the window, native dialogs and every file read and write. the renderer reaches
// these only through the ThermoApi bridge in preload (see shared/ipc.ts).
//
// main opens things on its own from three places, all pushed to the page as IPC.opened: paths on
// the command line, files dropped on the Dock icon or opened from Finder (macOS 'open-file', which
// can fire before ready), and Open Recent (also 'open-file'). they queue until the page has loaded.

import { resolve } from 'node:path'
import { app, BrowserWindow, Menu, session } from 'electron'
import { IPC, type MenuCommand } from '@shared/ipc.ts'
import { deliver, registerIpc } from './ipc.ts'
import { buildMenu } from './menu.ts'
import { scanPaths } from './scan.ts'
import { createWindow, isAppUrl } from './window.ts'

let window: BrowserWindow | null = null
let loaded = false
const pending: string[] = []
let flushTimer: NodeJS.Timeout | undefined

// several files dropped on the Dock arrive as one 'open-file' each; gather them into one scan
function scheduleFlush(): void {
  if (!loaded || !pending.length) return
  clearTimeout(flushTimer)
  flushTimer = setTimeout(flush, 100)
}

async function flush(): Promise<void> {
  const target = window
  if (!target || target.isDestroyed()) return
  const paths = pending.splice(0)
  if (!paths.length) return
  const scan = deliver(await scanPaths(paths), paths, target)
  if (!target.isDestroyed()) target.webContents.send(IPC.opened, scan)
}

app.on('open-file', (event, path) => {
  event.preventDefault()
  pending.push(path)
  if (window && !window.isDestroyed()) window.show()
  scheduleFlush()
})

// image or folder paths on the command line (dj-thermo <paths...>). flags are skipped, and so is
// the entry script that electron gets in dev and tests
function argvPaths(): string[] {
  const args = process.argv.slice(app.isPackaged ? 1 : 2)
  return args
    .filter((arg) => !arg.startsWith('-') && !arg.endsWith('.js') && arg !== '.')
    .map((arg) => resolve(arg))
}

function harden(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event, url) => {
      if (!isAppUrl(url)) event.preventDefault()
    })
    contents.on('will-redirect', (event, url) => {
      if (!isAppUrl(url)) event.preventDefault()
    })
    contents.on('will-attach-webview', (event) => event.preventDefault())
  })
  // the app needs no camera, location, notifications...; clipboard writes stay allowed for
  // copying values out of the viewer
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) =>
    callback(permission === 'clipboard-sanitized-write'),
  )
}

function send(command: MenuCommand): void {
  const target = BrowserWindow.getFocusedWindow() ?? window
  if (target && !target.isDestroyed()) target.webContents.send(IPC.menu, command)
}

app.whenReady().then(() => {
  harden()
  registerIpc()
  Menu.setApplicationMenu(buildMenu(send))
  pending.push(...argvPaths())
  window = createWindow()
  window.webContents.on('did-start-loading', () => {
    loaded = false
  })
  window.webContents.on('did-finish-load', () => {
    loaded = true
    scheduleFlush()
  })
  window.on('closed', () => {
    window = null
  })
})

app.on('window-all-closed', () => app.quit())
