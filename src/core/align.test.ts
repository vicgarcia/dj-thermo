import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  GOLDEN,
  goldenMeta,
  goldenTemps,
  readBytes,
  THERMAL_PATH,
  VISUAL_PATH,
} from '../../tests/fixtures.ts'
import {
  edges,
  FIT_SCALE_RANGE,
  FIT_SCALE_STEPS,
  fitVisual,
  fitVisualWidth,
  footprintRect,
  type GrayImage,
  nominalScale,
  resampleBox,
} from './align.ts'
import { readExif } from './exif.ts'

// written by scripts/align_fixture.py: the sample visual frame, gray, downscaled 4x
function goldenVisual(): GrayImage {
  const meta = JSON.parse(readFileSync(join(GOLDEN, 'visual_gray.json'), 'utf8'))
  return { width: meta.width, height: meta.height, data: readBytes(join(GOLDEN, 'visual_gray.u8')) }
}

describe('nominalScale', () => {
  it('is the visual focal over the thermal focal', () => {
    // M4T: 52 mm-equivalent thermal, 24 mm-equivalent wide
    expect(nominalScale(52, 24)).toBeCloseTo(goldenMeta().nominal_scale, 12)
  })

  it('gives the golden scale from the sample pair focal lengths', () => {
    const thermal = readExif(readBytes(THERMAL_PATH)).focalLength35mm
    const visual = readExif(readBytes(VISUAL_PATH)).focalLength35mm
    expect(thermal).not.toBeNull()
    expect(visual).not.toBeNull()
    expect(nominalScale(thermal!, visual!)).toBeCloseTo(goldenMeta().nominal_scale, 12)
  })
})

describe('footprintRect', () => {
  it('matches visual_crop box math', () => {
    const r = footprintRect(8064, 6048, { scale: 0.5, dx: 10, dy: -4 }, 640, 512)
    // 4032 px wide, 6.3 visual px per thermal px
    expect(r.width).toBeCloseTo(4032)
    expect(r.height).toBeCloseTo(512 * 6.3)
    expect(r.x + r.width / 2).toBeCloseTo(4032 + 63)
    expect(r.y + r.height / 2).toBeCloseTo(3024 - 4 * 6.3)
  })
})

describe('edges', () => {
  it('matches a hand-checked case', () => {
    // a 4x4 image with one bright pixel at (1, 1). smoothing (wraparound) spreads it into
    // [1,2,1]x[1,2,1]/16 around (1, 1); worked through np.gradient + hypot by hand
    const a = new Float32Array(16)
    a[5] = 16
    const s = [
      [1, 2, 1, 0],
      [2, 4, 2, 0],
      [1, 2, 1, 0],
      [0, 0, 0, 0],
    ]
    const grad = (r: number, c: number) => {
      const gx = c === 0 ? s[r][1] - s[r][0] : c === 3 ? s[r][3] - s[r][2] : (s[r][c + 1] - s[r][c - 1]) / 2
      const gy = r === 0 ? s[1][c] - s[0][c] : r === 3 ? s[3][c] - s[2][c] : (s[r + 1][c] - s[r - 1][c]) / 2
      return Math.hypot(gx, gy)
    }
    // spot-check the hand values: corner (0,0) gx = 1, gy = 1; center (1,1) is flat
    expect(grad(0, 0)).toBeCloseTo(Math.SQRT2)
    expect(grad(1, 1)).toBe(0)
    const g = Array.from({ length: 16 }, (_, i) => grad(Math.floor(i / 4), i % 4))
    const mean = g.reduce((x, y) => x + y) / 16
    const std = Math.sqrt(g.reduce((x, y) => x + (y - mean) ** 2, 0) / 16)
    const e = edges(a, 4, 4)
    for (let i = 0; i < 16; i++) expect(e[i]).toBeCloseTo((g[i] - mean) / (std + 1e-6), 5)
  })

  it('is zero on a flat image', () => {
    expect(Array.from(edges(new Float32Array(9).fill(3), 3, 3))).toEqual(Array.from({ length: 9 }, () => 0))
  })
})

describe('resampleBox', () => {
  it('averages on a downscale and keeps a constant image constant', () => {
    // a 2x downscale of a ramp: lanczos widened 2x, sampled at pixel centers 0.5, 1.5, 2.5, 3.5
    // around the output center 1 (PIL's coefficients), normalized
    const image = { width: 4, height: 1, data: new Uint8Array([0, 10, 20, 30]) }
    const out = resampleBox(image, { x: 0, y: 0, width: 4, height: 1 }, 2, 1)
    const sinc = (x: number) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x))
    const w = [0.5, 1.5, 2.5, 3.5].map((c) => sinc((c - 1) / 2) * sinc((c - 1) / 6))
    const want = w.reduce((sum, wi, i) => sum + wi * image.data[i], 0) / w.reduce((x, y) => x + y)
    expect(out[0]).toBeCloseTo(want, 4)
    const flat = { width: 8, height: 8, data: new Uint8Array(64).fill(7) }
    const out2 = resampleBox(flat, { x: 1.3, y: 2.1, width: 5.2, height: 3.7 }, 3, 5)
    for (const v of out2) expect(v).toBeCloseTo(7)
  })
})

// a full-size fit is ~2 s of pure compute alone; with the other suites running in parallel, or on a
// small ci runner, it can pass the default 5 s
describe('fitVisual', { timeout: 30_000 }, () => {
  const meta = goldenMeta()
  const stepSize = (2 * FIT_SCALE_RANGE * meta.nominal_scale) / (FIT_SCALE_STEPS - 1)

  function expectGolden(visual: GrayImage) {
    const fit = fitVisual(goldenTemps(), meta.width, meta.height, visual, meta.nominal_scale)
    expect(Math.abs(fit.scale - meta.fit.scale)).toBeLessThanOrEqual(stepSize * 1.001)
    expect(Math.abs(fit.dx - meta.fit.dx)).toBeLessThanOrEqual(1)
    expect(Math.abs(fit.dy - meta.fit.dy)).toBeLessThanOrEqual(1)
    expect(fit.score).toBeCloseTo(meta.fit.score, 1)
    expect(fit.scaleRatio).toBeCloseTo(fit.scale / meta.nominal_scale, 12)
  }

  it('matches the python fit on the sample pair', () => {
    expectGolden(goldenVisual())
  })

  it('still matches at the recommended downscale', () => {
    const full = goldenVisual()
    const width = fitVisualWidth(meta.exif.visual_size[0], meta.width, meta.nominal_scale)
    expect(width).toBeLessThan(full.width)
    const height = Math.round((width * full.height) / full.width)
    const box = { x: 0, y: 0, width: full.width, height: full.height }
    expectGolden({ width, height, data: resampleBox(full, box, width, height) })
    expect(fitVisualWidth(100, meta.width, meta.nominal_scale)).toBe(100)
  })
})
