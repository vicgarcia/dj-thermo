// the whole path on the real sample pair: open the thermal frame on its own (thermal only), load
// its visual from the Image panel, the viewer aligns the visual into an underlay, and an R-JPEG
// export of the overlay keeps the original temperatures byte for byte (checked with core rjpeg,
// and with exiftool when installed)

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { thermalData } from '../../src/core/rjpeg.ts'
import { launch, OPEN_TIMEOUT_MS, ROOT, shownShot } from './app.ts'

const THERMAL = join(ROOT, 'tests', 'fixtures', 'DJI_20260920110418_0005_T_wp06.JPG')
const VISUAL = join(ROOT, 'tests', 'fixtures', 'DJI_20260920110419_0005_V_wp06.JPG')
const SHOTS = join(ROOT, 'test-results')

function hasExiftool(): boolean {
  try {
    execFileSync('exiftool', ['-ver'])
    return true
  } catch {
    return false
  }
}

test('loads the visual, aligns and exports an overlay R-JPEG that keeps the temperatures', async () => {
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
  const target = join(out, 'overlay.JPG')
  await app.evaluate(({ dialog }, path) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: path })) as never
  }, target)
  await page.getByRole('button', { name: 'Save R-JPEG' }).click()
  await expect(page.locator('section[data-section="Export"] [role=status]')).toContainText('overlay.JPG')
  await app.close()

  const original = new Uint8Array(readFileSync(THERMAL))
  const exported = new Uint8Array(readFileSync(target))
  expect(Buffer.from(thermalData(exported)).equals(Buffer.from(thermalData(original)))).toBe(true)

  if (hasExiftool()) {
    const fromExiftool = execFileSync('exiftool', ['-b', '-ThermalData', target])
    expect(fromExiftool.equals(Buffer.from(thermalData(original)))).toBe(true)
    const size = execFileSync('exiftool', ['-s3', '-ImageSize', target]).toString().trim()
    expect(size).toBe('1280x1024')
  }
})
