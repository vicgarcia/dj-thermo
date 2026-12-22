// drives the main process through the real bridge: a folder on the command line, pairing via
// window.thermo.scanPaths, the readFile allowlist, and exports (dialogs stubbed in main)

import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, type ElectronApplication, expect, type Page, test } from '@playwright/test'
import type { ThermoApi } from '../../src/shared/ipc.ts'

// the renderer's env.d.ts isn't part of the node tsconfig; page.evaluate bodies run in the page
declare global {
  interface Window {
    thermo: ThermoApi
  }
}

const ROOT = join(import.meta.dirname, '..', '..')
const FIXTURES = join(ROOT, 'tests', 'fixtures')
const T = 'DJI_20260920110418_0005_T_wp06.JPG'
const V = 'DJI_20260920110419_0005_V_wp06.JPG'
// the Mavic 3T pair, in a subfolder; its names have no suffix
const M3T = join(FIXTURES, 'm3t')
const M3T_T = 'DJI_20261022053139_0097_T.JPG'
const M3T_V = 'DJI_20261022053139_0097_V.JPG'

let app: ElectronApplication
let page: Page
let out: string

test.beforeAll(async () => {
  out = await mkdtemp(join(tmpdir(), 'dj-thermo-e2e-'))
  app = await electron.launch({ args: [join(ROOT, 'out', 'main', 'index.js'), FIXTURES] })
  page = await app.firstWindow()
})

test.afterAll(async () => {
  await app.close()
  await rm(out, { recursive: true, force: true })
})

// replaces the native dialogs in main so tests can "pick" a folder or save path
async function stubDialogs(folder: string | null, savePath: string | null) {
  await app.evaluate(
    ({ dialog }, { folder, savePath }) => {
      dialog.showOpenDialog = (async () =>
        folder ? { canceled: false, filePaths: [folder] } : { canceled: true, filePaths: [] }) as never
      dialog.showSaveDialog = (async () =>
        savePath ? { canceled: false, filePath: savePath } : { canceled: true, filePath: '' }) as never
    },
    { folder, savePath },
  )
}

test('a folder on the command line opens and pairs', async () => {
  // the M4T pair and, in a subfolder, the M3T pair: two shots open as a grid
  await expect(page.locator('.grid-status')).toContainText('2 shots')
  const scan = await page.evaluate((dir) => window.thermo.scanPaths([dir]), FIXTURES)
  expect(scan.root).toBe(FIXTURES)
  const pairs = scan.shots.map((shot) => [shot.id, shot.thermal.kind, shot.visual?.name])
  expect(pairs).toEqual([
    [join(FIXTURES, T), 'thermal', V],
    [join(M3T, M3T_T), 'thermal', M3T_V],
  ])
  // the golden folder is scanned too; its non-DJI derived R-JPEG is listed, not read
  expect(scan.unpaired.map((entry) => entry.name)).toEqual(['derived.jpg'])
})

test('File ▸ New Window opens another window at the landing page', async () => {
  const opened = app.waitForEvent('window')
  await app.evaluate(({ Menu }) => {
    const file = Menu.getApplicationMenu()?.items.find((item) => item.label === 'File')
    file?.submenu?.items.find((item) => item.label === 'New Window')?.click()
  })
  const second = await opened
  await expect(second.getByRole('heading', { name: 'dj thermo' })).toBeVisible()
  expect(app.windows()).toHaveLength(2)
  await second.close()
  expect(app.windows()).toHaveLength(1)
})

test('a lone visual opens with its thermal partner', async () => {
  const scan = await page.evaluate((path) => window.thermo.scanPaths([path]), join(FIXTURES, V))
  expect(scan.shots.map((shot) => [shot.thermal.name, shot.visual?.name])).toEqual([[T, V]])
})

test('macOS open-file events are gathered into one opened scan', async () => {
  await page.evaluate(() => {
    const opened: unknown[] = []
    Object.assign(window, { opened })
    window.thermo.onOpened((scan) => opened.push(scan))
  })
  // what Finder does for two files dropped on the Dock icon: one event per file
  await app.evaluate(
    ({ app }, paths) => {
      for (const path of paths) app.emit('open-file', { preventDefault: () => {} }, path)
    },
    [join(FIXTURES, T), join(FIXTURES, V)],
  )
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { opened: unknown[] }).opened.length))
    .toBe(1)
  const shots = await page.evaluate(
    () => (window as unknown as { opened: { shots: { visual: { name: string } }[] }[] }).opened[0].shots,
  )
  expect(shots.map((shot) => shot.visual.name)).toEqual([V])
})

test('readFile serves only scanned files', async () => {
  const size = await page.evaluate(
    async (path) => (await window.thermo.readFile(path)).byteLength,
    join(FIXTURES, T),
  )
  expect(size).toBe((await readFile(join(FIXTURES, T))).byteLength)
  for (const path of [join(ROOT, 'package.json'), `${FIXTURES}/golden/../${T}`, 'package.json']) {
    const error = await page.evaluate(
      (path) => window.thermo.readFile(path).then(() => null, (error: Error) => error.message),
      path,
    )
    expect(error, path).not.toBeNull()
  }
})

test('ipc inputs are validated', async () => {
  const error = await page.evaluate(() =>
    window.thermo.scanPaths('/' as never).then(() => null, (error: Error) => error.message),
  )
  expect(error).toMatch(/expected an array/)
})

test('writeExport refuses a folder that was not chosen', async () => {
  const error = await page.evaluate(
    (folder) =>
      window.thermo
        .writeExport(folder, 'a.png', new Uint8Array([1]))
        .then(() => null, (error: Error) => error.message),
    out,
  )
  expect(error).toMatch(/chooseExportFolder/)
  expect(await readdir(out)).toEqual([])
})

test('writeExport never overwrites and keeps names inside the folder', async () => {
  await stubDialogs(null, null)
  expect(await page.evaluate(() => window.thermo.chooseExportFolder())).toBeNull()
  await stubDialogs(out, null)
  expect(await page.evaluate(() => window.thermo.chooseExportFolder())).toBe(out)
  const written = await page.evaluate(async (folder) => {
    const paths: string[] = []
    for (const [name, byte] of [
      ['shot.png', 1],
      ['shot.png', 2],
      ['shot.png', 3],
      ['../escape.png', 4],
    ] as const) {
      paths.push(await window.thermo.writeExport(folder, name, new Uint8Array([byte])))
    }
    return paths
  }, out)
  expect(written).toEqual([
    join(out, 'shot.png'),
    join(out, 'shot (2).png'),
    join(out, 'shot (3).png'),
    join(out, '_escape.png'),
  ])
  expect([...(await readFile(join(out, 'shot.png')))]).toEqual([1])
  expect([...(await readFile(join(out, 'shot (3).png')))]).toEqual([3])
  expect((await readdir(out)).sort()).toEqual(['_escape.png', 'shot (2).png', 'shot (3).png', 'shot.png'])
})

test('saveImage writes where the dialog says', async () => {
  const target = join(out, 'saved.png')
  await stubDialogs(null, target)
  const path = await page.evaluate(
    () => window.thermo.saveImage('ignored.png', new Uint8Array([7, 8])),
  )
  expect(path).toBe(target)
  expect([...(await readFile(target))]).toEqual([7, 8])
  await stubDialogs(null, null)
  expect(await page.evaluate(() => window.thermo.saveImage('x.png', new Uint8Array([1])))).toBeNull()
})

test('showInFolder only reveals known paths', async () => {
  // stubbed so the test doesn't open Finder or Explorer windows
  await app.evaluate(({ shell }) => {
    shell.showItemInFolder = () => {}
  })
  await page.evaluate((path) => window.thermo.showInFolder(path), join(out, 'shot.png'))
  const error = await page.evaluate(
    () => window.thermo.showInFolder('/etc/hosts').then(() => null, (error: Error) => error.message),
  )
  expect(error).toMatch(/not known/)
})

test('window.open and navigation away are denied', async () => {
  const opened = await page.evaluate(() => window.open('https://example.com') === null)
  expect(opened).toBe(true)
  expect(app.windows()).toHaveLength(1)
  await page.evaluate(() => {
    window.location.href = 'https://example.com'
  })
  await page.waitForTimeout(300)
  expect(page.url()).toMatch(/^file:/)
})
