// the Mavic 3T pair end to end: its params come from the APP4 block, its visible thermal picture is
// 640x512 rather than 2x, and its wide camera is 4000x3000. the app reads, aligns and exports it
// the same way as the M4T pair

import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { readExif } from '../../src/core/exif.ts'
import { decodeThermal, thermalData } from '../../src/core/rjpeg.ts'
import { launch, OPEN_TIMEOUT_MS, ROOT, shownShot } from './app.ts'

const THERMAL = join(ROOT, 'tests', 'fixtures', 'm3t', 'DJI_20261022053139_0097_T.JPG')
const VISUAL = join(ROOT, 'tests', 'fixtures', 'm3t', 'DJI_20261022053139_0097_V.JPG')
const SHOTS = join(ROOT, 'test-results')

test('opens, aligns and exports an M3T pair', async () => {
  const app = await launch([THERMAL, VISUAL])
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })

  // the editor appears once the pair has decoded and aligned
  const shot = shownShot(page)
  await expect(shot).toBeVisible({ timeout: OPEN_TIMEOUT_MS })
  const image = shot.locator('section[data-section="Image"]')
  await expect(image.locator('.files dd')).toHaveText(['DJI_20261022053139_0097_T.JPG', 'DJI_20261022053139_0097_V.JPG'])
  // the params grid, from APP4
  const params = image.locator('.params')
  await expect(params).toContainText('640×512')
  await expect(params).toContainText('0.95')
  await expect(params).toContainText('9.3 m')
  await expect(params).toContainText('50%')
  await expect(params).toContainText('25.0 °C')

  // the visual aligns into an underlay: a fit near the nominal 24 / 40 scale
  const fit = shot.locator('section[data-section="Underlay"] .hint')
  await expect(fit).toContainText('edge score')
  const text = (await fit.textContent()) ?? ''
  const scale = Number(/scale ([\d.]+)×/.exec(text)?.[1])
  expect(scale).toBeGreaterThan(0.9)
  expect(scale).toBeLessThan(1.1)
  await page.screenshot({ path: join(SHOTS, 'm3t.png') })

  const out = mkdtempSync(join(tmpdir(), 'dj-thermo-m3t-'))
  const target = join(out, 'overlay.JPG')
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: path })) as never
  }, target)
  await page.getByRole('button', { name: 'Save R-JPEG' }).click()
  await expect(page.locator('section[data-section="Export"] [role=status]')).toContainText('overlay.JPG', {
    timeout: 15_000,
  })
  await app.close()

  // the export keeps the temperatures and params, at the M3T's own picture size
  const original = new Uint8Array(readFileSync(THERMAL))
  const exported = new Uint8Array(readFileSync(target))
  expect(Buffer.from(thermalData(exported)).equals(Buffer.from(thermalData(original)))).toBe(true)
  expect(decodeThermal(exported).params).toEqual(decodeThermal(original).params)
  const exif = readExif(exported)
  expect([exif.model, exif.pictureWidth, exif.pictureHeight]).toEqual(['M3T', 640, 512])
})
