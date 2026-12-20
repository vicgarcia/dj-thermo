// the whole path on the real sample pair: open the thermal frame, main pairs it with its visual,
// the viewer aligns the visual into an underlay, and an R-JPEG export of the overlay keeps the
// original temperatures byte for byte (checked with core rjpeg, and with exiftool when installed)

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'
import { thermalData } from '../../src/core/rjpeg.ts'

const ROOT = join(import.meta.dirname, '..', '..')
const THERMAL = join(ROOT, 'tests', 'fixtures', 'DJI_20260920110418_0005_T_wp06.JPG')
const SHOTS = join(ROOT, 'test-results')

function hasExiftool(): boolean {
  try {
    execFileSync('exiftool', ['-ver'])
    return true
  } catch {
    return false
  }
}

test('pairs, aligns and exports an overlay R-JPEG that keeps the temperatures', async () => {
  const app = await electron.launch({ args: [join(ROOT, 'out', 'main', 'index.js'), THERMAL] })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })

  // the golden fit from the python library: 0.97x nominal scale, shifted (-9, 6) thermal px
  const fit = page.locator('section[data-section="Underlay"] .hint')
  await expect(fit).toContainText('0.970', { timeout: 30_000 })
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
