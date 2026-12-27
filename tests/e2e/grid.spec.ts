// opens a folder of many thermal shots (links to the fixture under DJI-style names, plus one broken
// file) and checks the grid: rendered thumbnails, virtualization, selection, batch apply,
// the export sheet, and opening a shot in the viewer

import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { type ElectronApplication, expect, type Page, test } from '@playwright/test'
import { cssString, launch, linkOrCopy, OPEN_TIMEOUT_MS, ROOT, shownShot } from './app.ts'

const FIXTURES = join(ROOT, 'tests', 'fixtures')
const THERMAL = join(FIXTURES, 'DJI_20260920110418_0005_T_wp06.JPG')
const VISUAL = join(FIXTURES, 'DJI_20260920110419_0005_V_wp06.JPG')
const SHOTS = 60
const SHOTS_DIR_PREFIX = 'dj-thermo-grid-'
const RESULTS = join(ROOT, 'test-results')

let dir: string
let app: ElectronApplication
let page: Page

// DJI_<timestamp>_<index>_T_wp06.JPG, a second apart, like a real flight
function thermalName(i: number): string {
  const second = String(18 + (i % 40)).padStart(2, '0')
  const minute = String(4 + Math.floor(i / 40)).padStart(2, '0')
  return `DJI_2026092011${minute}${second}_${String(5 + i).padStart(4, '0')}_T_wp06.JPG`
}

// the cell of shot i, by its id (mounted cells aren't in a fixed DOM order while scrolling)
function cell(i: number) {
  return page.locator(`.thumb[data-id$=${cssString(sep + thermalName(i))}]`)
}

// a cheap fingerprint of a thumbnail canvas: pixel spread (0 = blank) and a sum of the pixels
async function canvasStats(index: number) {
  return cell(index).locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    let min = 255
    let max = 0
    let sum = 0
    let colored = 0
    for (let i = 0; i < data.length; i += 4) {
      const luma = (data[i] + data[i + 1] + data[i + 2]) / 3
      min = Math.min(min, luma)
      max = Math.max(max, luma)
      sum += data[i] * 3 + data[i + 1] * 5 + data[i + 2] * 7
      if (Math.abs(data[i] - data[i + 2]) > 8) colored++
    }
    return { width: canvas.width, spread: max - min, sum, colored }
  })
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), SHOTS_DIR_PREFIX))
  // links keep the folder tiny: the fixture is ~2 MB
  for (let i = 0; i < SHOTS; i++) await linkOrCopy(THERMAL, join(dir, thermalName(i)))
  await linkOrCopy(VISUAL, join(dir, 'DJI_20260920110419_0005_V_wp06.JPG'))
  // sorts last: a _T file that isn't a radiometric JPEG
  await writeFile(join(dir, 'DJI_20260920119999_9999_T_wp06.JPG'), 'not a jpeg')
  app = await launch([dir])
  page = await app.firstWindow()
})

test.afterAll(async () => {
  await app?.close()
  await rm(dir, { recursive: true, force: true })
})

test('renders thumbnails for the cells in view only', async () => {
  await expect(page.locator('.grid-screen')).toBeVisible()
  await expect(page.locator('.thumb.is-ready').first()).toBeVisible({ timeout: 20_000 })
  const stats = await canvasStats(0)
  expect(stats.width).toBeGreaterThan(100)
  expect(stats.spread).toBeGreaterThan(40)
  // virtualized: far fewer cells mounted than shots
  const mounted = await page.locator('.thumb').count()
  expect(mounted).toBeGreaterThan(5)
  expect(mounted).toBeLessThan(SHOTS)
  await expect(page.locator('.grid-status')).toContainText(`${SHOTS + 1} shots`)
  await expect(page.locator('.thumb .badge').first()).toHaveText(/T only|T\+V/)
  // let the visible ones finish before the screenshot
  await expect
    .poll(async () => page.locator('.thumb.is-loading').count(), { timeout: 20_000 })
    .toBe(0)
  await page.screenshot({ path: join(RESULTS, 'grid.png') })
})

test('shows a decode error and keeps going', async () => {
  const scroller = page.locator('.grid-scroll')
  await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight))
  const broken = page.locator('.thumb.is-error')
  await expect(broken).toHaveCount(1, { timeout: 20_000 })
  await expect(broken).toContainText('Can’t decode')
  await page.screenshot({ path: join(RESULTS, 'grid-error.png') })
  await scroller.evaluate((el) => (el.scrollTop = 0))
  await expect(cell(0)).toHaveClass(/is-ready/)
})

test('selects with click, ⌘-click, ⇧-click, ⌘A and Esc', async () => {
  await cell(0).click()
  await expect(page.locator('.thumb.selected')).toHaveCount(1)
  await cell(3).click({ modifiers: ['Shift'] })
  await expect(page.locator('.thumb.selected')).toHaveCount(4)
  await cell(1).click({ modifiers: ['ControlOrMeta'] })
  await expect(page.locator('.thumb.selected')).toHaveCount(3)
  await expect(page.locator('.grid-status')).toContainText('3 selected')
  await page.keyboard.press('ControlOrMeta+a')
  await expect(page.locator('.grid-status')).toContainText(`${SHOTS + 1} selected`)
  await page.keyboard.press('Escape')
  await expect(page.locator('.thumb.selected')).toHaveCount(0)
  // arrows move focus; space toggles the focused shot
  await cell(0).click()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.thumb.focused')).toHaveAttribute('data-id', /_0006_T_/)
  await page.keyboard.press('Space')
  await expect(page.locator('.thumb.selected')).toHaveCount(2)
})

test('batch apply re-renders the selected thumbnails', async () => {
  await cell(0).click()
  await expect(cell(0)).toHaveClass(/is-ready/)
  await expect(cell(1)).toHaveClass(/is-ready/)
  const before = await canvasStats(0)
  const untouched = await canvasStats(1)
  expect(before.colored).toBeGreaterThan(100)
  await page.getByLabel('Palette').selectOption('gray')
  await page.getByRole('button', { name: /Apply to 1 selected/ }).click()
  // white hot is gray: nothing colored left in the re-rendered thumbnail
  await expect.poll(async () => (await canvasStats(0)).colored, { timeout: 20_000 }).toBe(0)
  expect((await canvasStats(1)).sum).toBe(untouched.sum)
  await page.screenshot({ path: join(RESULTS, 'grid-batch.png') })
})

test('opens the export sheet', async () => {
  await page.getByRole('button', { name: /^Export/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Export' })
  await expect(sheet).toBeVisible()
  // png is the only format, so there is nothing to pick
  await expect(sheet.getByRole('radio')).toHaveCount(0)
  await page.screenshot({ path: join(RESULTS, 'grid-export.png') })
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
})

test('batch exports pngs into the chosen folder, never overwriting', async () => {
  const out = join(dir, 'out')
  await rm(out, { recursive: true, force: true })
  await mkdir(out)
  // answer the folder dialog without showing it
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [folder] })) as typeof dialog.showOpenDialog
  }, out)
  await page.keyboard.press('Escape')
  await cell(0).click()
  await cell(1).click({ modifiers: ['Shift'] })
  const sheet = page.getByRole('dialog', { name: 'Export' })

  // ⌘E arrives from the app menu
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.send('thermo:menu', 'export'))
  await expect(sheet).toBeVisible()
  await sheet.getByRole('button', { name: /Choose Folder/ }).click()
  // decoding and rendering both shots, beside the app's startup model load
  await expect(sheet.locator('.summary')).toHaveText('2 exported', { timeout: OPEN_TIMEOUT_MS })
  await page.screenshot({ path: join(RESULTS, 'grid-export-done.png') })
  await sheet.getByRole('button', { name: 'Done' }).click()

  // the same export again lands beside the first, as " (2)" copies
  await page.getByRole('button', { name: /^Export/ }).click()
  await sheet.getByRole('button', { name: /Choose Folder/ }).click()
  await expect(sheet.locator('.summary')).toHaveText('2 exported', { timeout: OPEN_TIMEOUT_MS })
  await sheet.getByRole('button', { name: 'Done' }).click()
  const files = await readdir(out)
  // keep one for a look at the legend
  await cp(join(out, files.find((name) => name.endsWith('.png'))!), join(RESULTS, 'export-sample.png'))
  expect(files).toHaveLength(4)
  expect(files.every((name) => name.endsWith('.png'))).toBe(true)
  expect(files.filter((name) => name.endsWith(' (2).png'))).toHaveLength(2)
})

test('double-click opens the viewer', async () => {
  const name = thermalName(2)
  await cell(2).dblclick()
  await expect(page.locator('.grid-screen')).toBeHidden()
  await expect(shownShot(page).locator('section[data-section="Image"] .files dd').first()).toHaveText(name!, {
    timeout: OPEN_TIMEOUT_MS,
  })
  await page.screenshot({ path: join(RESULTS, 'grid-viewer.png') })
})

test('home screen', async () => {
  // close the folder from the viewer: back to the grid, then the close button
  await page.getByRole('button', { name: 'Back to grid' }).click()
  await page.getByRole('button', { name: 'Close folder' }).click()
  await expect(page.getByRole('button', { name: /Open Folder/ })).toBeVisible()
  await page.screenshot({ path: join(RESULTS, 'home.png') })
})
