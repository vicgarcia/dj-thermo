// runs Segment Anything inside the built app, once per backend: loads the bundled model through
// window.thermo.readModel, embeds the fixture thermal image's visible picture and clicks the roof.
//
// it drives the built sam.worker asset directly (found by name in out/renderer/assets) with the
// same message shape as workers/rpc.ts, so it exercises the real worker, wasm asset, CSP and
// file:// loading without a test hook in production code. skipped when the model isn't fetched.

import { existsSync } from 'node:fs'
import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'
import type { ThermoApi } from '../../src/shared/ipc.ts'
import type { SamBackend, SamEmbedResult } from '../../src/shared/types.ts'

const ROOT = join(import.meta.dirname, '..', '..')
const THERMAL = join(ROOT, 'tests', 'fixtures', 'DJI_20260920110418_0005_T_wp06.JPG')
const MODELS = join(ROOT, 'resources', 'models')
const MODEL_FILES = [
  'vision_encoder.onnx',
  'vision_encoder.onnx_data',
  'prompt_encoder_mask_decoder.onnx',
  'prompt_encoder_mask_decoder.onnx_data',
]
// on the roof, which fills the upper part of the 1280x1024 picture
const ROOF_POINT: [number, number] = [640, 150]
const MIN_AREA = 0.05
const MAX_AREA = 0.8

const haveModel = MODEL_FILES.every((name) => existsSync(join(MODELS, name)))

type Run = {
  backend: SamBackend
  webgpuError: string | null
  loadMs: number
  embed: SamEmbedResult
  embedAgainMs: number
  predictMs: number[]
  boxMs: number
  area: number
  boxArea: number
  hit: boolean
  score: number
}

async function samWorkerAsset(): Promise<string> {
  const name = (await readdir(join(ROOT, 'out', 'renderer', 'assets'))).find((n) => /^sam\.worker-.*\.js$/.test(n))
  if (!name) throw new Error('no built sam worker; run npm run build')
  return `./assets/${name}`
}

for (const backends of [['webgpu', 'wasm'], ['wasm']] as SamBackend[][]) {
  test(`segments the roof (${backends.join(' → ')})`, async () => {
    test.skip(!haveModel, 'model not fetched (npm run fetch-model)')
    test.setTimeout(180_000)
    const worker = await samWorkerAsset()
    // launched as `electron .` from the repo, like npm run dev, so main's app path (and with it
    // resources/models) is the repo root rather than out/main
    const app = await electron.launch({ args: ['.'], cwd: ROOT })
    const page = await app.firstWindow()
    page.on('console', (msg) => console.log(`[page] ${msg.text()}`))

    const run = await page.evaluate(
      async ({ worker, files, backends, image, point }): Promise<Run> => {
        const w = new Worker(worker, { type: 'module' })
        let nextId = 0
        const call = <T>(method: string, args: unknown[], transfer: Transferable[] = []): Promise<T> =>
          new Promise((resolve, reject) => {
            const id = nextId++
            const listener = (event: MessageEvent) => {
              if (event.data.id !== id) return
              w.removeEventListener('message', listener)
              if (event.data.ok) resolve(event.data.value)
              else reject(new Error(event.data.error))
            }
            w.addEventListener('message', listener)
            w.postMessage({ id, method, args }, transfer)
          })

        const thermo = (window as unknown as { thermo: ThermoApi }).thermo
        let start = performance.now()
        const bytes = await Promise.all(files.map((name) => thermo.readModel(name)))
        const model = Object.fromEntries(files.map((name, i) => [name, bytes[i]]))
        const loaded = await call<{ backend: SamBackend; webgpuError: string | null }>('load', [model, backends])
        const loadMs = performance.now() - start

        // main only serves files that came from a scan or dialog this session
        await thermo.scanPaths([image])
        const jpeg = await thermo.readFile(image)
        const bitmap = await createImageBitmap(new Blob([jpeg as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }))
        const embed = await call<SamEmbedResult>('embed', [bitmap])
        start = performance.now()
        await call('embed', [bitmap])
        const embedAgainMs = performance.now() - start

        type Mask = { mask: Uint8Array; width: number; height: number; score: number }
        const predictMs: number[] = []
        let mask: Mask | null = null
        for (let i = 0; i < 3; i++) {
          start = performance.now()
          mask = await call<Mask>('predict', [embed.id, [[point[0], point[1], 1]]])
          predictMs.push(performance.now() - start)
        }
        start = performance.now()
        const boxed = await call<Mask>('predict', [embed.id, [], [0, 0, embed.width, embed.height * 0.4]])
        const boxMs = performance.now() - start
        const missing = await call<Mask | null>('predict', ['no-such-id', [[1, 1, 1]]])
        if (missing !== null) throw new Error('predict on an unknown id should be null')

        const areaOf = (m: Mask) => m.mask.reduce((sum, v) => sum + v, 0) / (m.width * m.height)
        w.terminate()
        return {
          backend: loaded.backend,
          webgpuError: loaded.webgpuError,
          loadMs,
          embed,
          embedAgainMs,
          predictMs,
          boxMs,
          area: areaOf(mask!),
          boxArea: areaOf(boxed),
          hit: mask!.mask[point[1] * mask!.width + point[0]] === 1,
          score: mask!.score,
        }
      },
      { worker, files: MODEL_FILES, backends, image: THERMAL, point: ROOF_POINT },
    )

    console.log(`sam ${backends.join(' → ')}: ${JSON.stringify(run)}`)
    await mkdir(join(ROOT, 'test-results'), { recursive: true })
    await writeFile(join(ROOT, 'test-results', `sam-${backends.join('-')}.json`), JSON.stringify(run, null, 2))
    await app.close()

    if (backends[0] === 'wasm') expect(run.backend).toBe('wasm')
    expect(run.embed.backend).toBe(run.backend)
    expect([run.embed.width, run.embed.height]).toEqual([1280, 1024])
    expect(run.hit).toBe(true)
    expect(run.area).toBeGreaterThan(MIN_AREA)
    expect(run.area).toBeLessThan(MAX_AREA)
    expect(run.boxArea).toBeGreaterThan(MIN_AREA)
    expect(run.boxArea).toBeLessThan(MAX_AREA)
  })
}
