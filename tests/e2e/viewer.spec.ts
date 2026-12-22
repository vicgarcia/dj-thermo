// the single-shot viewer against the built app: opens the sample pair from the command line and
// drives the panels, a mask, a probe and the hover readout. screenshots land in
// test-results/ for judging the layout against the old web viewer

import { copyFileSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type ElectronApplication, expect, type Page, test } from '@playwright/test'
import { launch, linkOrCopy, OPEN_TIMEOUT_MS, ROOT, shownShot } from './app.ts'

const THERMAL = join(ROOT, 'tests', 'fixtures', 'DJI_20260920110418_0005_T_wp06.JPG')
const VISUAL = join(ROOT, 'tests', 'fixtures', 'DJI_20260920110419_0005_V_wp06.JPG')
const SHOTS = join(ROOT, 'test-results')

// masks and probes both have Rect, Polygon and Auto, so their controls are found within a panel
const panel = (page: Page, title: 'Masks' | 'Probes') => page.locator(`section[data-section="${title}"]`)

// the client point at the centre of thermal pixel (x, y) of the 640x512 frame. aiming at a pixel's
// edge reads either neighbour once a fractional display scale (125 % on many windows laptops)
// rounds the mouse position
type Box = { x: number; y: number; width: number; height: number }
const pixel = (box: Box, x: number, y: number): [number, number] => [
  box.x + ((x + 0.5) / 640) * box.width,
  box.y + ((y + 0.5) / 512) * box.height,
]

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  // both files: a thermal on its own would open thermal only
  app = await launch([THERMAL, VISUAL])
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  // the editor appears once the pair has decoded and aligned
  await expect(shownShot(page)).toBeVisible({ timeout: OPEN_TIMEOUT_MS })
})

test.afterAll(async () => {
  await app.close()
})

// a cheap fingerprint of the thermal canvas's pixels
function thermalSum(): Promise<number> {
  return page.getByTestId('thermal').evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    let sum = 0
    for (let i = 0; i < data.length; i += 4) sum += data[i] * 3 + data[i + 1] * 5 + data[i + 2] * 7
    return sum
  })
}

// how many non-empty pixels the histogram canvas has
function histogramInk(): Promise<number> {
  return page.locator('canvas.histogram').evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    let ink = 0
    for (let i = 3; i < data.length; i += 4) if (data[i]) ink++
    return ink
  })
}

test('shows the shot with every panel', async () => {
  await expect(page.locator('section[data-section="Image"] .files dd').first()).toHaveText('DJI_20260920110418_0005_T_wp06.JPG')
  for (const title of ['Image', 'Mode', 'Thresholds', 'Render', 'Masks', 'Probes', 'Export']) {
    await expect(page.locator(`section[data-section="${title}"]`)).toBeVisible()
  }
  // opened as a pair, so the underlay panel shows
  await expect(page.locator('section[data-section="Underlay"]')).toBeVisible()
  await expect(page.locator('section[data-section="Image"] .files dd').nth(1)).toHaveText('DJI_20260920110419_0005_V_wp06.JPG')
  await expect(page.locator('section[data-section="Underlay"] .hint')).not.toHaveText('Aligning the visual frame…', {
    timeout: 30_000,
  })
  // a single shot has no grid to go back to
  await expect(page.locator('.viewer-back')).toHaveCount(0)
  await expect.poll(thermalSum).toBeGreaterThan(0)
  await expect.poll(histogramInk).toBeGreaterThan(1000)
  await page.screenshot({ path: join(SHOTS, 'viewer.png') })
})

test('mode and palette change the render', async () => {
  const before = await thermalSum()
  await page.getByLabel('Palette').selectOption('viridis')
  await expect.poll(thermalSum).not.toBe(before)
  const viridis = await thermalSum()
  await page.getByLabel('Mode').selectOption('iso')
  await expect(page.locator('section[data-section="Mode"] .info')).toContainText('fixed temperature steps')
  // isotherms start on turbo, as in the old viewer
  await expect(page.getByLabel('Palette')).toHaveValue('turbo')
  await expect.poll(thermalSum).not.toBe(viridis)
  await page.screenshot({ path: join(SHOTS, 'viewer-iso.png') })
  await page.getByLabel('Mode').selectOption('abs')
  await expect(page.getByLabel('Palette')).toHaveValue('viridis')
})

test('the threshold sliders fix the band and reset goes back to full range', async () => {
  const max = Number(await page.getByTestId('range-max').textContent())
  const before = await thermalSum()
  await page.getByRole('spinbutton', { name: 'Upper' }).fill(String(max - 5))
  await page.getByRole('spinbutton', { name: 'Upper' }).press('Enter')
  await expect(page.locator('.band-mode .hint')).toContainText('Fixed band')
  await expect.poll(thermalSum).not.toBe(before)
  await page.getByRole('button', { name: 'Reset to full range' }).click()
  await expect(page.locator('.band-mode .hint')).toHaveText('Full range (auto)')
})

test('hovering the image reads out °C', async () => {
  const box = (await page.getByTestId('frame').boundingBox())!
  await page.mouse.move(...pixel(box, 320, 256))
  await expect(page.getByTestId('readout')).toBeVisible()
  await expect(page.getByTestId('readout')).toContainText('°C')
  await expect(page.getByTestId('readout')).toContainText('(320, 256)')
})

test('a rect mask narrows the histogram range', async () => {
  const fullMin = await page.getByTestId('range-min').textContent()
  const fullMax = await page.getByTestId('range-max').textContent()
  await panel(page, 'Masks').getByRole('button', { name: 'Rect', exact: true }).click()
  const box = (await page.getByTestId('frame').boundingBox())!
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.4)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 5 })
  await page.mouse.up()
  await expect(page.locator('li[data-mask="M1"]')).toContainText('% of frame')
  const min = await page.getByTestId('range-min').textContent()
  const max = await page.getByTestId('range-max').textContent()
  expect(min !== fullMin || max !== fullMax).toBe(true)
  expect(Number(min)).toBeGreaterThanOrEqual(Number(fullMin))
  expect(Number(max)).toBeLessThanOrEqual(Number(fullMax))
  await page.screenshot({ path: join(SHOTS, 'viewer-mask.png') })
  // un-applying it restores the full range
  await page.locator('li[data-mask="M1"] input[type=checkbox]').first().uncheck()
  await expect(page.getByTestId('range-max')).toHaveText(fullMax!)
  await page.keyboard.press('Escape')
})

test('point and area probes list their readings', async () => {
  await page.getByRole('button', { name: 'Point', exact: true }).click()
  const box = (await page.getByTestId('frame').boundingBox())!
  await page.mouse.click(...pixel(box, 160, 128))
  const item = page.locator('li[data-probe="P1"]')
  await expect(item).toContainText(/-?\d+\.\d\d °C/)
  await expect(item).toContainText('at (160, 128)')
  await panel(page, 'Probes').getByRole('button', { name: 'Rect', exact: true }).click()
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.75, { steps: 5 })
  await page.mouse.up()
  const area = page.locator('li[data-probe="A1"]')
  await expect(area).toContainText('max')
  // probes have no add / subtract: a second rect is a probe of its own
  await expect(panel(page, 'Probes').getByRole('button', { name: 'Subtract' })).toHaveCount(0)
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.6)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.75, { steps: 5 })
  await page.mouse.up()
  await expect(page.locator('li[data-probe="A2"]')).toContainText('max')
  await expect(page.locator('li[data-probe^="A"]')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await page.screenshot({ path: join(SHOTS, 'viewer-probes.png') })
})

test('auto segments a clicked object into the selected mask and area probe, or shows why it cannot', async () => {
  test.setTimeout(120_000)
  const button = panel(page, 'Masks').getByRole('button', { name: 'Auto', exact: true })
  // the model loads in the background once the viewer opens (needs resources/models)
  const status = panel(page, 'Masks').getByTestId('sam-status')
  await expect
    .poll(async () => ((await button.isEnabled()) ? 'ready' : await status.textContent()), { timeout: 60_000 })
    .toMatch(/^(ready|Auto unavailable)/)
  if (await button.isDisabled()) {
    await expect(button).toBeDisabled()
    return
  }
  await button.click()
  // segmenting the visual shows only the visual; the thermal source shows only the thermal render
  const masksPanel = panel(page, 'Masks')
  await masksPanel.getByRole('radio', { name: 'Thermal' }).click()
  await expect(page.locator('.layer.underlay')).toHaveCount(0)
  await expect(page.locator('.layer.thermal')).toHaveCount(1)
  await masksPanel.getByRole('radio', { name: 'Visual' }).click()
  await expect(page.locator('.layer.thermal')).toHaveCount(0)
  await expect(page.locator('.layer.underlay')).toHaveCount(1)
  const box = (await page.getByTestId('frame').boundingBox())!
  // a spot on the warm roof
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.15)
  await expect(status).toContainText('Score', {
    timeout: 60_000,
  })
  // the pending mask is painted on the next frame
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.screenshot({ path: join(SHOTS, 'viewer-sam.png') })
  const before = await page.locator('li[data-mask].active .hint').textContent()
  await page.keyboard.press('Enter')
  // accepted into the active mask: its pixel count grows, and the full view comes back
  await expect(page.locator('li[data-mask].active .hint')).not.toHaveText(before!)
  await expect(page.locator('.layer.thermal')).toHaveCount(1)
  await expect(button).not.toHaveClass(/on/)
  // the same click with the probes' Auto becomes a new area probe with readings
  await panel(page, 'Probes').getByRole('button', { name: 'Auto', exact: true }).click()
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.15)
  await expect(panel(page, 'Probes').getByTestId('sam-status')).toContainText('Score', { timeout: 60_000 })
  await page.keyboard.press('Enter')
  await expect(page.locator('li[data-probe="A3"]')).toContainText('max')
  await page.keyboard.press('Escape')
})

test('saves a PNG and an R-JPEG of the view', async () => {
  const out = mkdtempSync(join(tmpdir(), 'dj-thermo-viewer-export-'))
  // the save dialog answers with a path in the temp folder
  const stub = (path: string) =>
    app.evaluate(({ dialog }, target) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath: target })) as never
    }, path)
  await stub(join(out, 'view.png'))
  await page.getByRole('button', { name: 'Save PNG' }).click()
  // composing right after the SAM test can take several seconds while the gpu is still busy
  await expect(page.locator('section[data-section="Export"] [role=status]')).toContainText('Saved', {
    timeout: 15_000,
  })
  const png = readFileSync(join(out, 'view.png'))
  expect(png.subarray(1, 4).toString()).toBe('PNG')
  await stub(join(out, 'view.JPG'))
  await page.getByRole('button', { name: 'Save R-JPEG' }).click()
  await expect(page.locator('section[data-section="Export"] [role=status]')).toContainText('view.JPG', {
    timeout: 15_000,
  })
  const jpeg = readFileSync(join(out, 'view.JPG'))
  expect([jpeg[0], jpeg[1]]).toEqual([0xff, 0xd8])
})

test('a thermal image alone hides the underlay tools', async () => {
  // a folder with only the thermal frame, so nothing pairs with it
  const dir = mkdtempSync(join(tmpdir(), 'dj-thermo-viewer-'))
  const lone = join(dir, 'DJI_20260920110418_0005_T_wp06.JPG')
  copyFileSync(THERMAL, lone)
  const single = await launch([lone])
  const window = await single.firstWindow()
  // the startup model load shares the cpu with this open, so give it the open's time
  await expect(shownShot(window)).toBeVisible({ timeout: OPEN_TIMEOUT_MS })
  await expect(window.locator('section[data-section="Image"] .files dd').first()).toBeVisible()
  await expect(window.locator('section[data-section="Underlay"]')).toHaveCount(0)
  await expect(window.locator('section[data-section="Image"] .files')).toContainText('Load image')
  await expect(window.getByLabel('Out of band').locator('option[value=clear]')).toHaveCount(0)
  await window.screenshot({ path: join(SHOTS, 'viewer-thermal-only.png') })
  // a single image's bar names it and leads back to the start page
  const bar = window.locator('.viewer-bar')
  await expect(bar).toContainText('DJI_20260920110418_0005_T_wp06.JPG')
  await bar.getByRole('button', { name: 'Close image' }).click()
  await expect(window.getByRole('heading', { name: 'dj thermo' })).toBeVisible()
  await single.close()
})

test('steps through a folder and keeps each shot\'s probes for the session', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dj-thermo-viewer-'))
  await linkOrCopy(THERMAL, join(dir, 'DJI_20260920110418_0005_T_wp06.JPG'))
  await linkOrCopy(THERMAL, join(dir, 'DJI_20260920110430_0006_T_wp06.JPG'))
  const folder = await launch([dir])
  const window = await folder.firstWindow()
  await window.locator('.thumb').first().dblclick()
  // stepping loads the next shot under a loading screen, so check the shot that is shown
  const shot = shownShot(window)
  await expect(shot.locator('.viewer-position')).toHaveText('1 / 2', { timeout: OPEN_TIMEOUT_MS })
  await expect(shot.locator('.viewer-back')).toBeVisible()
  await window.getByRole('button', { name: 'Point', exact: true }).click()
  const box = (await window.getByTestId('frame').boundingBox())!
  await window.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(window.locator('li[data-probe="P1"]')).toBeVisible()
  await window.keyboard.press('Escape') // drops the tool
  await window.keyboard.press('ArrowRight')
  await expect(shot.locator('.viewer-position')).toHaveText('2 / 2', { timeout: OPEN_TIMEOUT_MS })
  await expect(shot.locator('li[data-probe="P1"]')).toHaveCount(0)
  await window.keyboard.press('ArrowLeft')
  await expect(shot.locator('.viewer-position')).toHaveText('1 / 2', { timeout: OPEN_TIMEOUT_MS })
  await expect(shot.locator('li[data-probe="P1"]')).toBeVisible()
  await window.keyboard.press('Escape') // no tool: back to the grid
  await expect(window.locator('.viewer')).toHaveCount(0)
  await folder.close()
})
