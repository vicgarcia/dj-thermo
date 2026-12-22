// the viewer's loading screen: it blocks the viewer while a shot's thermal image decodes and its
// visual aligns, then the editor appears whole, in one go. a failed step still clears it and says
// why. segment anything isn't waited for: auto stays off until it loads, or says why it didn't

import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { expect, test } from '@playwright/test'
import { THERMAL_PATH, VISUAL_PATH } from '../fixtures.ts'
import { launch, linkOrCopy, MAIN, profile } from './app.ts'

const ELECTRON = createRequire(import.meta.url)('electron') as string
const ALIGNED = /^scale .*× nominal · shift \(-?\d+, -?\d+\) px · edge score/

async function folder(): Promise<{ dir: string; dispose: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), 'dj-thermo-loading-'))
  return { dir, dispose: () => rm(dir, { recursive: true, force: true, maxRetries: 10 }) }
}

test('opening a pair blocks the viewer until the editor is whole, then shows it at once', async () => {
  const app = await launch([THERMAL_PATH, VISUAL_PATH])
  const page = await app.firstWindow()
  await expect(page.getByTestId('loading')).toBeVisible()
  await expect(page.getByTestId('loading')).toContainText(basename(VISUAL_PATH))

  // while it loads, the screen takes every click and any editor under it is inert
  const blocking = await page.evaluate(() => ({
    onTop: document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('[data-testid="loading"]') !== null,
    inert: [...document.querySelectorAll<HTMLElement>('.viewer-view')].every((view) => view.inert),
  }))
  expect(blocking).toEqual({ onTop: true, inert: true })

  // the moment the screen goes, everything must already be there: looked at in the same task as
  // the screen's removal, so nothing can fill in between
  const atReveal = await page.evaluate(
    () =>
      new Promise<Record<string, unknown>>((resolve) => {
        const viewer = document.querySelector('.viewer')!
        if (!viewer.querySelector('[data-testid="loading"]')) return resolve({ missed: true })
        const observer = new MutationObserver(() => {
          if (viewer.querySelector('[data-testid="loading"]')) return
          observer.disconnect()
          const thermal = document.querySelector<HTMLCanvasElement>('[data-testid="thermal"]')!
          const pixels = thermal.getContext('2d')!.getImageData(0, 0, thermal.width, thermal.height).data
          let ink = 0
          for (let i = 0; i < pixels.length; i += 4) ink += pixels[i] + pixels[i + 1] + pixels[i + 2]
          const underlay = document.querySelector<HTMLCanvasElement>('.layer.underlay')
          resolve({
            hint: document.querySelector('section[data-section="Underlay"] .hint')?.textContent,
            thermalInk: ink > 0,
            underlayWidth: underlay?.width ?? 0,
            frameWidth: document.querySelector('.stage .frame')?.getBoundingClientRect().width ?? 0,
            views: document.querySelectorAll('.viewer-view').length,
            hidden: document.querySelectorAll('.viewer-view.incoming').length,
            inert: [...document.querySelectorAll<HTMLElement>('.viewer-view')].some((view) => view.inert),
          })
        })
        observer.observe(viewer, { childList: true, subtree: true })
      }),
  )
  expect(atReveal.missed).toBeUndefined()
  expect(atReveal.hint).toMatch(ALIGNED)
  expect(atReveal).toMatchObject({ thermalInk: true, underlayWidth: 1280, views: 1, hidden: 0, inert: false })
  expect(atReveal.frameWidth).toBeGreaterThan(0)
  await app.close()
})

test('a failed alignment clears the loading screen and says why', async () => {
  const { dir, dispose } = await folder()
  await linkOrCopy(THERMAL_PATH, join(dir, basename(THERMAL_PATH)))
  // the visual with its 35 mm focal length tag (0xa405, little-endian) renamed to one nothing reads
  const visual = readFileSync(VISUAL_PATH)
  const tag = visual.indexOf(Buffer.from([0x05, 0xa4, 0x03, 0x00]))
  expect(tag).toBeGreaterThan(0)
  visual[tag] = 0xff
  await writeFile(join(dir, basename(VISUAL_PATH)), visual)

  const app = await launch([dir])
  const page = await app.firstWindow()
  await expect(page.locator('.viewer')).toBeVisible()
  await expect(page.getByTestId('loading')).toHaveCount(0, { timeout: 30_000 })
  await expect(page.locator('section[data-section="Underlay"] .hint')).toHaveText(
    'Underlay unavailable: no 35 mm focal length in the exif',
  )
  // the rest of the editor works without the underlay
  await expect(page.getByTestId('thermal')).toBeVisible()
  await expect(page.locator('section[data-section="Masks"]')).toBeVisible()
  await app.close()
  await dispose()
})

test('a thermal image that will not decode clears the loading screen and shows the error', async () => {
  const { dir, dispose } = await folder()
  await writeFile(join(dir, basename(THERMAL_PATH)), 'not a jpeg')

  const app = await launch([dir])
  const page = await app.firstWindow()
  await expect(page.locator('.viewer-status.error')).toContainText(`Can't read ${basename(THERMAL_PATH)}`, {
    timeout: 30_000,
  })
  await expect(page.getByTestId('loading')).toHaveCount(0)
  await app.close()
  await dispose()
})

test('a model that fails to load keeps auto off and says why, without holding the editor', async () => {
  const shared = await profile()
  const app = await launch([], { userData: shared.arg })
  const page = await app.firstWindow()
  await expect(page.getByRole('heading', { name: 'dj thermo' })).toBeVisible()
  // the model read fails from here on; a reload starts the page's startup load again
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('thermo:read-model')
    ipcMain.handle('thermo:read-model', () => {
      throw new Error('the model files are gone')
    })
  })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'dj thermo' })).toBeVisible()

  // opened as a second launch, as from Explorer or Finder
  const second = spawn(ELECTRON, [MAIN, shared.arg, THERMAL_PATH, VISUAL_PATH], { stdio: 'ignore' })
  await new Promise((resolve) => second.on('exit', resolve))
  await expect(page.locator('section[data-section="Underlay"] .hint')).toHaveText(ALIGNED, { timeout: 30_000 })
  await expect(page.getByTestId('loading')).toHaveCount(0)

  const masks = page.locator('section[data-section="Masks"]')
  await expect(masks.getByRole('button', { name: 'Auto', exact: true })).toBeDisabled()
  await expect(masks.getByTestId('sam-status')).toHaveText(
    /^Auto unavailable: Segment Anything model files are missing .*the model files are gone/,
  )
  await app.close()
  await shared.dispose()
})
