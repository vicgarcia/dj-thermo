// the dj-thermo command against the app: the same photos and settings, exported by the app's batch
// export and by the built cli run in electron's node mode, as the installed command runs. the two
// draw on different builds of skia, so they are compared within a tolerance, not byte for byte

import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { expect, test } from '@playwright/test'
import { M3T_THERMAL_PATH, M3T_VISUAL_PATH, THERMAL_PATH, VISUAL_PATH } from '../fixtures.ts'
import { launch, linkOrCopy, OPEN_TIMEOUT_MS, ROOT } from './app.ts'

const CLI = join(ROOT, 'out', 'main', 'cli.js')
const ELECTRON = createRequire(import.meta.url)('electron') as unknown as string
// the legend's box, at 2x: its text is drawn by two font renderers and differs by whole glyph edges
const LEGEND = { width: 364, height: 88 }
// 0–255 per channel outside the legend. measured: mean 0.6, max 8
const MAX_MEAN_DIFF = 1
const MAX_DIFF = 16

async function pixels(path: string) {
  const image = await loadImage(path)
  const context = createCanvas(image.width, image.height).getContext('2d')
  context.drawImage(image, 0, 0)
  return { width: image.width, height: image.height, data: context.getImageData(0, 0, image.width, image.height).data }
}

test('renders what the app exports', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dj-thermo-cli-'))
  const [input, fromApp, fromCli] = ['in', 'app', 'cli'].map((name) => join(dir, name))
  await mkdir(input)
  await mkdir(fromApp)
  for (const path of [THERMAL_PATH, VISUAL_PATH, M3T_THERMAL_PATH, M3T_VISUAL_PATH]) {
    await linkOrCopy(path, join(input, basename(path)))
  }

  const app = await launch([input])
  const page = await app.firstWindow()
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [folder] })) as never
  }, fromApp)
  await page.locator('.batch-export button').click()
  await page.getByRole('button', { name: 'Choose Folder…' }).click()
  await expect(page.getByText('2 exported')).toBeVisible({ timeout: OPEN_TIMEOUT_MS })
  await app.close()

  const { stdout } = await promisify(execFile)(ELECTRON, [CLI, 'render', input, '--out', fromCli, '--json'], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  })
  expect(JSON.parse(stdout).failures).toEqual([])

  const names = (await readdir(fromApp)).sort()
  expect(names).toHaveLength(2)
  expect((await readdir(fromCli)).sort()).toEqual(names)
  for (const name of names) {
    const a = await pixels(join(fromApp, name))
    const b = await pixels(join(fromCli, name))
    expect([b.width, b.height]).toEqual([a.width, a.height])
    let sum = 0
    let max = 0
    let count = 0
    for (let y = 0; y < a.height; y++) {
      for (let x = 0; x < a.width; x++) {
        if (x >= a.width - LEGEND.width && y >= a.height - LEGEND.height) continue
        for (let c = 0; c < 3; c++) {
          const at = (y * a.width + x) * 4 + c
          const diff = Math.abs(a.data[at] - b.data[at])
          sum += diff
          max = Math.max(max, diff)
          count++
        }
      }
    }
    console.log('cli against app', name, { mean: sum / count, max })
    expect(sum / count).toBeLessThan(MAX_MEAN_DIFF)
    expect(max).toBeLessThanOrEqual(MAX_DIFF)
  }
})
