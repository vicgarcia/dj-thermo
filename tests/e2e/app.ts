// what every e2e spec shares: launching the built app, and making test folders on any OS.
//
// each launch gets a fresh user data folder, so specs never touch the real app profile, and
// instances started side by side (parallel workers, or a spec opening a second app) each hold their
// own single-instance lock instead of handing their paths to whichever app started first

import { copyFile, link, mkdtemp, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'

export const ROOT = join(import.meta.dirname, '..', '..')
export const MAIN = join(ROOT, 'out', 'main', 'index.js')

// --user-data-dir is a chromium switch electron honors for app.getPath('userData') and the lock
export async function profile(): Promise<{ arg: string; dispose: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), 'dj-thermo-profile-'))
  return {
    arg: `--user-data-dir=${dir}`,
    // windows can keep a just-closed app's files locked for a moment
    dispose: () => rm(dir, { recursive: true, force: true, maxRetries: 10 }).catch(() => {}),
  }
}

// the built app with `paths` on its command line. `entry` is what electron runs: the main bundle,
// or '.' with cwd ROOT to launch like npm run dev
export async function launch(
  paths: string[] = [],
  options: { entry?: string; cwd?: string; userData?: string } = {},
): Promise<ElectronApplication> {
  const own = options.userData ? null : await profile()
  const app = await electron.launch({
    args: [options.entry ?? MAIN, options.userData ?? own!.arg, ...paths],
    cwd: options.cwd,
  })
  if (own) app.on('close', () => void own.dispose())
  return app
}

// a link to `target` at `path`, so test folders stay small. windows only lets admins (or developer
// mode) make symlinks, so it falls back to a hard link, and across drives to a copy
export async function linkOrCopy(target: string, path: string): Promise<void> {
  try {
    await symlink(target, path)
  } catch {
    try {
      await link(target, path)
    } catch {
      await copyFile(target, path)
    }
  }
}

// the viewer's shot once it is shown and usable. while a shot loads, and for the frame it draws
// hidden, the viewer is busy and the previous and next shots can both be in the page
export const shownShot = (page: Page) => page.locator('.viewer[aria-busy="false"] .viewer-view')

// how long a shot may take to open: decode and alignment, beside the startup model load on a slow
// runner
export const OPEN_TIMEOUT_MS = 60_000

// a css attribute-selector string for `value`: JSON's escaping of '\' and '"' is valid css, so
// windows paths work in selectors like [data-id$=...]
export const cssString = (value: string) => JSON.stringify(value)

// a PNG's size from its IHDR chunk: width and height are big-endian at bytes 16 and 20
export function pngSize(png: Uint8Array): { width: number; height: number } {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  return { width: view.getUint32(16), height: view.getUint32(20) }
}
