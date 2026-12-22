// how the app is reached from outside its window: a second launch while it runs (what Explorer's
// Open with and the taskbar jump list do on windows) and the menu's keyboard shortcuts, which on
// windows work with no menu bar shown

import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launch, MAIN, OPEN_TIMEOUT_MS, profile, ROOT, shownShot } from './app.ts'

const FIXTURES = join(ROOT, 'tests', 'fixtures')
const T = 'DJI_20260920110418_0005_T_wp06.JPG'
// the electron package resolves to its binary's path
const ELECTRON = createRequire(import.meta.url)('electron') as string

test('a second launch hands its file to the running app and quits', async () => {
  const shared = await profile()
  const app = await launch([], { userData: shared.arg })
  const page = await app.firstWindow()
  await expect(page.getByRole('heading', { name: 'dj thermo' })).toBeVisible()

  // the app started again with a file, from another folder, with a relative path
  const second = spawn(ELECTRON, [MAIN, shared.arg, T], { cwd: FIXTURES, stdio: 'ignore' })
  const code = await new Promise((resolve) => second.on('exit', resolve))
  expect(code).toBe(0)

  await expect(shownShot(page).locator('section[data-section="Image"] .files dd').first()).toHaveText(T, {
    timeout: OPEN_TIMEOUT_MS,
  })
  expect(app.windows()).toHaveLength(1)
  await app.close()
  await shared.dispose()
})

// macOS always shows its menu bar, and AppKit takes key equivalents only from real key events,
// which sendInputEvent doesn't make
test('menu shortcuts work with the menu bar hidden', async () => {
  test.skip(process.platform === 'darwin', 'the menu bar is always shown on macOS')
  const app = await launch([FIXTURES])
  const page = await app.firstWindow()
  await page.locator('.thumb').first().dblclick()
  await expect(page.locator('.viewer')).toBeVisible()
  // keys from playwright's page.keyboard never reach the menu (they skip the browser's key
  // handling), so these go in as native input events. those reach it only in the focused window,
  // and with other apps open beside this one (parallel workers) it may not be
  const press = (keyCode: string) =>
    app.evaluate(({ BrowserWindow }, keyCode) => {
      const window = BrowserWindow.getAllWindows()[0]
      window.focus()
      const contents = window.webContents
      contents.sendInputEvent({ type: 'keyDown', keyCode, modifiers: ['control'] })
      contents.sendInputEvent({ type: 'keyUp', keyCode, modifiers: ['control'] })
    }, keyCode)

  // Show Grid
  await press('G')
  await expect(page.locator('.grid-screen')).toBeVisible()
  // New Window
  const opened = app.waitForEvent('window')
  await press('N')
  await opened
  expect(app.windows()).toHaveLength(2)
  await app.close()
})
