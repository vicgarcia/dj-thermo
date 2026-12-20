// runs the built align worker inside the real app on the sample pair and compares the fit and the
// underlay with the python goldens.
//
// the worker is started from its built asset (out/renderer/assets/align.worker-*.js, found here on
// disk) relative to the page's own url, so production code needs no test hook. the page talks to
// it with the same {id, method, args} messages rpc.ts uses.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'
import type { ThermoApi } from '../../src/shared/ipc.ts'
import { FIT_SCALE_RANGE, FIT_SCALE_STEPS } from '../../src/core/align.ts'
import type { FitResult } from '../../src/shared/types.ts'
import type { AlignTimings } from '../../src/renderer/src/workers/align.worker.ts'
import { goldenMeta, GOLDEN, VISUAL_PATH } from '../fixtures.ts'

const ROOT = join(import.meta.dirname, '..', '..')
const ASSETS = join(ROOT, 'out', 'renderer', 'assets')
const UNDERLAY_WIDTH = 1280
const UNDERLAY_HEIGHT = 1024
// mean |gray difference| against python's lanczos underlay, 0–255. ~5 at the golden fit; one
// thermal px off (2 underlay px) is ~19 on this textured roof
const MAX_MEAN_DIFF = 8

type Result = {
  fit: FitResult
  ms: AlignTimings
  totalMs: number // first call, cold jit, as the app's first alignment
  warmMs: number // a second call on the same worker
  size: [number, number]
  meanDiff: number
}

test('align worker fits the sample pair like the python', async () => {
  const workerFile = readdirSync(ASSETS).find((name) => /^align\.worker-.*\.js$/.test(name))
  expect(workerFile, 'built align worker asset').toBeDefined()
  const meta = goldenMeta()
  // the visual goes on the command line because readFile serves only files opened in the session
  const app = await electron.launch({ args: [join(ROOT, 'out', 'main', 'index.js'), VISUAL_PATH] })
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')

  const args = {
    workerPath: `assets/${workerFile}`,
    // the goldens aren't openable through readFile, so they cross as base64
    tempsBase64: readFileSync(join(GOLDEN, 'thermal.f32')).toString('base64'),
    visualPath: VISUAL_PATH,
    goldenBase64: readFileSync(join(GOLDEN, 'aligned_visual.png')).toString('base64'),
    width: meta.width,
    height: meta.height,
    nominalScale: meta.nominal_scale,
    underlayWidth: UNDERLAY_WIDTH,
    underlayHeight: UNDERLAY_HEIGHT,
  }
  const result: Result = await page.evaluate(async (a) => {
    const thermo = (window as unknown as { thermo: ThermoApi }).thermo
    const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
    const worker = new Worker(new URL(a.workerPath, location.href), { type: 'module' })
    const call = (method: string, callArgs: unknown[]) =>
      new Promise<never>((resolve, reject) => {
        worker.onmessage = (event) => {
          if (event.data.ok) resolve(event.data.value)
          else reject(new Error(event.data.error))
        }
        worker.onerror = (event) => reject(new Error(event.message))
        worker.postMessage({ id: 0, method, args: callArgs })
      })

    const temps = new Float32Array(fromBase64(a.tempsBase64).buffer)
    const visual = await thermo.readFile(a.visualPath)
    type Aligned = { fit: FitResult; underlay: ImageBitmap; ms: AlignTimings }
    const align = () =>
      call('align', [temps, a.width, a.height, visual, a.nominalScale, a.underlayWidth, a.underlayHeight])
    let started = performance.now()
    const { fit, underlay, ms } = (await align()) as Aligned
    const totalMs = performance.now() - started
    started = performance.now()
    ;((await align()) as Aligned).underlay.close()
    const warmMs = performance.now() - started
    worker.terminate()

    const grayOf = (bitmap: ImageBitmap) => {
      const canvas = new OffscreenCanvas(a.underlayWidth, a.underlayHeight)
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(bitmap, 0, 0, a.underlayWidth, a.underlayHeight)
      const rgba = ctx.getImageData(0, 0, a.underlayWidth, a.underlayHeight).data
      const out = new Float32Array(a.underlayWidth * a.underlayHeight)
      for (let i = 0; i < out.length; i++) {
        out[i] = 0.299 * rgba[4 * i] + 0.587 * rgba[4 * i + 1] + 0.114 * rgba[4 * i + 2]
      }
      return out
    }
    const golden = await createImageBitmap(new Blob([fromBase64(a.goldenBase64)]))
    const mine = grayOf(underlay)
    const theirs = grayOf(golden)
    let diff = 0
    for (let i = 0; i < mine.length; i++) diff += Math.abs(mine[i] - theirs[i])
    const size: [number, number] = [underlay.width, underlay.height]
    return { fit, ms, totalMs, warmMs, size, meanDiff: diff / mine.length }
  }, args)
  await app.close()

  console.log('align worker', JSON.stringify(result))
  const step = (2 * FIT_SCALE_RANGE * meta.nominal_scale) / (FIT_SCALE_STEPS - 1)
  expect(Math.abs(result.fit.scale - meta.fit.scale)).toBeLessThanOrEqual(step * 1.001)
  expect(Math.abs(result.fit.dx - meta.fit.dx)).toBeLessThanOrEqual(1)
  expect(Math.abs(result.fit.dy - meta.fit.dy)).toBeLessThanOrEqual(1)
  expect(result.fit.score).toBeCloseTo(meta.fit.score, 1)
  expect(result.size).toEqual([UNDERLAY_WIDTH, UNDERLAY_HEIGHT])
  expect(result.meanDiff).toBeLessThan(MAX_MEAN_DIFF)
})
