// the whole path on the real sample pair: open the thermal frame on its own (thermal only), load
// its visual from the Image panel, the viewer aligns the visual into an underlay, and a PNG export
// of the overlay comes out at the underlay's size, named for its settings

import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launch, OPEN_TIMEOUT_MS, pngSize, ROOT, shownShot } from './app.ts'

const THERMAL = join(ROOT, 'tests', 'fixtures', 'DJI_20260920110418_0005_T_wp06.JPG')
const VISUAL = join(ROOT, 'tests', 'fixtures', 'DJI_20260920110419_0005_V_wp06.JPG')
const SHOTS = join(ROOT, 'test-results')

test('loads the visual, aligns and exports the overlay as a PNG', async () => {
  const app = await launch([THERMAL])
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })

  // a thermal opened on its own starts thermal only, with no folder row
  const shot = shownShot(page)
  await expect(shot).toBeVisible({ timeout: OPEN_TIMEOUT_MS })
  const image = shot.locator('section[data-section="Image"]')
  await expect(image.locator('.files dt')).toHaveText(['Thermal', 'Visual'])
  await expect(image.locator('.files dd').first()).toHaveText('DJI_20260920110418_0005_T_wp06.JPG')
  await expect(image.getByRole('button', { name: 'Load image' })).toBeVisible()
  await expect(shot.locator('section[data-section="Underlay"]')).toHaveCount(0)

  // the dialog opens on the likely partner; the stub records that and picks it
  await app.evaluate(({ dialog }, path) => {
    const calls: unknown[] = []
    Object.assign(globalThis, { visualDialogCalls: calls })
    dialog.showOpenDialog = (async (...args: unknown[]) => {
      calls.push(args.at(-1))
      return { canceled: false, filePaths: [path] }
    }) as never
  }, VISUAL)
  await image.getByRole('button', { name: 'Load image' }).click()
  // the shot reopens with its visual once that has aligned
  await expect(image.locator('.files dd').nth(1)).toHaveText('DJI_20260920110419_0005_V_wp06.JPG', {
    timeout: OPEN_TIMEOUT_MS,
  })
  const options = await app.evaluate(() => (globalThis as unknown as { visualDialogCalls: { defaultPath: string }[] }).visualDialogCalls)
  expect(options[0].defaultPath).toBe(VISUAL)

  // the golden fit from the python library: 0.97x nominal scale, shifted (-9, 6) thermal px
  const fit = shot.locator('section[data-section="Underlay"] .hint')
  await expect(fit).toContainText('0.970')
  await expect(fit).toContainText('(-9, 6)')
  await page.screenshot({ path: join(SHOTS, 'integration-underlay.png') })

  const out = mkdtempSync(join(tmpdir(), 'dj-thermo-integration-'))
  const target = join(out, 'overlay.png')
  // the stub saves to the temp folder and keeps the name the app suggested
  await app.evaluate(({ dialog }, path) => {
    const names: string[] = []
    Object.assign(globalThis, { suggestedNames: names })
    dialog.showSaveDialog = (async (...args: unknown[]) => {
      names.push((args.at(-1) as { defaultPath: string }).defaultPath)
      return { canceled: false, filePath: path }
    }) as never
  }, target)
  await page.getByRole('button', { name: 'Save PNG' }).click()
  await expect(page.locator('section[data-section="Export"] [role=status]')).toContainText('overlay.png')
  const suggested = await app.evaluate(() => (globalThis as unknown as { suggestedNames: string[] }).suggestedNames)
  await app.close()

  expect(suggested[0]).toMatch(/DJI_20260920110418_0005_T_wp06_overlay_inferno_[\d.-]+\.png$/)
  expect(pngSize(readFileSync(target))).toEqual({ width: 1280, height: 1024 })
})
