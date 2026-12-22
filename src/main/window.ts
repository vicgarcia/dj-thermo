// the app window and what counts as "the app" for navigation and ipc sender checks

import { join } from 'node:path'
import { app, BrowserWindow, type BrowserWindowConstructorOptions } from 'electron'
import { isPageUrl, type Page } from './pageUrl.ts'

const devUrl = process.env.ELECTRON_RENDERER_URL
const pageFile = join(import.meta.dirname, '../renderer/index.html')
const page: Page = { devUrl, file: pageFile }

// the dev server's origin in dev, else exactly the bundled index.html (any hash or query)
export const isAppUrl = (url: string) => isPageUrl(url, page)

// how far a new window steps down and right from the one it was opened from, like Finder's cascade
const CASCADE_OFFSET = 24

// the page draws its own empty title strip (.titlebar in index.css) and the native title bar is
// hidden. macOS insets the traffic lights into the strip; windows overlays its own minimize,
// maximize and close buttons (with snap layouts) on the strip's right end, in the app's colors.
// no menu bar is shown there: the menu is still set, so its shortcuts work
const TITLEBAR_HEIGHT = 40
const BACKGROUND = '#111111'
const chrome: BrowserWindowConstructorOptions =
  process.platform === 'darwin'
    ? { titleBarStyle: 'hiddenInset' }
    : {
        titleBarStyle: 'hidden',
        titleBarOverlay: { color: BACKGROUND, symbolColor: '#e6e6e6', height: TITLEBAR_HEIGHT },
      }

// a packaged app's windows take its executable's icon; in dev, windows would show electron's
// (macOS dev sets the dock icon in index.ts instead)
const devIcon =
  app.isPackaged || process.platform === 'darwin'
    ? undefined
    : join(import.meta.dirname, '..', '..', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png')

// a new window at the landing page; `from` is the window it cascades from, if any
export function createWindow(from?: BrowserWindow): BrowserWindow {
  const origin = from?.getBounds()
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    ...(origin && { x: origin.x + CASCADE_OFFSET, y: origin.y + CASCADE_OFFSET }),
    minWidth: 960,
    minHeight: 600,
    backgroundColor: BACKGROUND,
    ...chrome,
    ...(devIcon && { icon: devIcon }),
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
