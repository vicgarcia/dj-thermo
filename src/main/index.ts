// main process: the window, native dialogs and every file read and write. the renderer reaches
// these only through the ThermoApi bridge in preload (see shared/ipc.ts).
//
// main opens things on its own from four places, all pushed to the page as IPC.opened: paths on
// the command line, files dropped on the Dock icon or opened from Finder (macOS 'open-file', which
// can fire before ready), Open Recent (also 'open-file'), and a second launch while the app runs
// (on windows, Explorer's Open with and the taskbar jump list start a new process). they queue
// until the page has loaded. with several windows open (File ▸ New Window) they go to the one
// focused last.

import { join } from 'node:path'
import { app, BrowserWindow, Menu, session } from 'electron'
import { IPC, type MenuCommand } from '@shared/ipc.ts'
import { argvPaths, type SecondLaunch, secondLaunchPaths } from './argv.ts'
import { deliver, registerIpc } from './ipc.ts'
import { buildMenu } from './menu.ts'
import { scanPaths } from '@files/scan.ts'
import { createWindow, isAppUrl } from './window.ts'

// windows groups taskbar buttons and the jump list's recent files by this id; it has to match the
// one electron-builder gives the installer's shortcuts, its appId
if (process.platform === 'win32' && app.isPackaged) app.setAppUserModelId('dev.vicgarcia.dj-thermo')

// the window that main-initiated opens go to: the one focused last
let window: BrowserWindow | null = null
const loaded = new WeakSet<BrowserWindow>()
const pending: string[] = []
let flushTimer: NodeJS.Timeout | undefined

// several files dropped on the Dock arrive as one 'open-file' each; gather them into one scan
function scheduleFlush(): void {
  if (!window || !loaded.has(window) || !pending.length) return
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

// paths opened from outside go to the window they will land in, brought to the front
function open(paths: string[]): void {
  pending.push(...paths)
  if (window && !window.isDestroyed()) {
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  }
  scheduleFlush()
}

app.on('open-file', (event, path) => {
  event.preventDefault()
  open([path])
})

// this launch's own paths; electron gets the app path as well in dev and tests
const launchPaths = argvPaths(process.argv.slice(app.isPackaged ? 1 : 2), process.cwd())

// one app per user (per user data folder, strictly): a second launch hands its paths to the running
// one and quits, instead of opening a second app with its own windows and session allowlists
const primary = app.requestSingleInstanceLock({ paths: launchPaths } satisfies SecondLaunch)
if (!primary) app.quit()
// a bare second launch (the app's icon clicked again) has no paths and just brings it forward
app.on('second-instance', (_event, _argv, _cwd, data) => open(secondLaunchPaths(data)))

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

function openWindow(): void {
  const opened = createWindow(window && !window.isDestroyed() ? window : undefined)
  window = opened
  opened.on('focus', () => {
    window = opened
    scheduleFlush()
  })
  opened.webContents.on('did-start-loading', () => loaded.delete(opened))
  opened.webContents.on('did-finish-load', () => {
    loaded.add(opened)
    scheduleFlush()
  })
  opened.on('closed', () => {
    if (window !== opened) return
    const others = BrowserWindow.getAllWindows().filter((other) => other !== opened)
    window = others.find((other) => !other.isDestroyed()) ?? null
  })
}

app.whenReady().then(() => {
  // the second launch quits without a window
  if (!primary) return
  // packaged builds take the icon from the bundle; in dev the dock would show Electron's
  if (!app.isPackaged) app.dock?.setIcon(join(import.meta.dirname, '..', '..', 'build', 'icon.png'))
  harden()
  registerIpc()
  Menu.setApplicationMenu(buildMenu(send, openWindow))
  pending.push(...launchPaths)
  openWindow()
})

app.on('window-all-closed', () => app.quit())
