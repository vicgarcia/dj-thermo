// the app window and what counts as "the app" for navigation and ipc sender checks

import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { BrowserWindow } from 'electron'

const devUrl = process.env.ELECTRON_RENDERER_URL
const pageFile = join(import.meta.dirname, '../renderer/index.html')
const pageUrl = pathToFileURL(pageFile).href

// the dev server's origin in dev, else exactly the bundled index.html (any hash or query)
export function isAppUrl(url: string): boolean {
  try {
    if (devUrl) return new URL(url).origin === new URL(devUrl).origin
    return url.split(/[?#]/)[0] === pageUrl
  } catch {
    return false
  }
}

export function createWindow(): BrowserWindow {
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
      webviewTag: false,
      spellcheck: false,
    },
  })
  if (devUrl) window.loadURL(devUrl)
  else window.loadFile(pageFile)
  return window
}
