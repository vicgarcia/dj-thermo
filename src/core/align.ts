// lines the visual frame up with the thermal frame. ports nominal_scale / visual_crop / _edges /
// fit_visual from the old dji-thermal thermal.py: start from the focal-length ratio, then search
// scale (±10%, 21 steps) and shift (±40 thermal px, via FFT cross-correlation of edge maps).
// pure: works on pixel arrays; decoding the visual JPEG happens in align.worker.
//
// the visual can be passed at any resolution: scale is a fraction of its width and dx/dy are in
// thermal pixels, so neither depends on it. a full 8064x6048 frame is needless work: downscale it
// to fitVisualWidth() first (footprint ≈ thermal resolution, ~1540 px wide on the M4T). that lands
// on the full-resolution python fit and takes ~0.6 s; the cost is mostly 21 x (two lanczos crops,
// two edge maps, one 600x720 fft correlation), so a bigger visual barely changes it.

import type { FitResult } from '@shared/types.ts'
import { fastSize, irfft2, rfft2 } from './fft.ts'

export type GrayImage = { width: number; height: number; data: Uint8Array | Uint8ClampedArray | Float32Array }
export type Rect = { x: number; y: number; width: number; height: number }

type Real = Uint8Array | Uint8ClampedArray | Float32Array | Float64Array

export const FIT_SCALE_RANGE = 0.1 // ± fraction of the nominal scale searched
export const FIT_SCALE_STEPS = 21
export const FIT_MARGIN = 40 // ± thermal px of shift searched
// visual px per thermal px that fitVisualWidth aims for at the smallest searched scale. the
// golden fit holds from below 1x (a 1000 px wide visual) up to full resolution
export const FIT_OVERSAMPLE = 1

// keeps the edge normalization finite on a flat image, as in the python
const EDGE_EPS = 1e-6

// thermal footprint width as a fraction of the visual width, from 35 mm-equivalent focal lengths.
// the thermal camera is the longer lens, so its footprint is the visual focal over the thermal
// focal (e.g. 24 / 52 ≈ 0.46 on the M4T)
export function nominalScale(thermalFocal35: number, visualFocal35: number): number {
  return visualFocal35 / thermalFocal35
}

// the region of the visual frame (in visual pixels) that the thermal frame covers. same box as
// visual_crop in the python; it can reach past the frame's edges
export function footprintRect(
  visualWidth: number,
  visualHeight: number,
  fit: Pick<FitResult, 'scale' | 'dx' | 'dy'>,
  thermalWidth: number,
  thermalHeight: number,
): Rect {
  const width = fit.scale * visualWidth
  const pxPerThermal = width / thermalWidth
  const height = thermalHeight * pxPerThermal
  const cx = visualWidth / 2 + fit.dx * pxPerThermal
  const cy = visualHeight / 2 + fit.dy * pxPerThermal
  return { x: cx - width / 2, y: cy - height / 2, width, height }
}

// the visual width to downscale to before fitVisual: enough for the footprint to cover
// FIT_OVERSAMPLE visual px per thermal px at the widest searched scale, never upscaling
export function fitVisualWidth(visualWidth: number, thermalWidth: number, scale0: number): number {
  const minScale = scale0 * (1 - FIT_SCALE_RANGE)
  return Math.min(visualWidth, Math.ceil((FIT_OVERSAMPLE * thermalWidth) / minScale))
}

// ---- resampling ----

// one output pixel's source taps
type Taps = { start: Int32Array; count: Int32Array; weights: Float64Array; maxTaps: number }

// PIL's lanczos (a = 3): sinc(x) sinc(x / 3) inside |x| < 3. a cheaper triangle kernel was tried;
// it moved dy by a pixel and the score by ~0.03 off the golden
const LANCZOS_A = 3

function sinc(x: number): number {
  if (x === 0) return 1
  const px = Math.PI * x
  return Math.sin(px) / px
}

function lanczos(x: number): number {
  return x > -LANCZOS_A && x < LANCZOS_A ? sinc(x) * sinc(x / LANCZOS_A) : 0
}

// PIL's resample coefficients: the kernel is widened by the downscale factor so every source
// pixel counts, sampled at pixel centers, normalized per output pixel
function taps(inSize: number, box0: number, box1: number, outSize: number): Taps {
  const scale = (box1 - box0) / outSize
  const filterScale = Math.max(scale, 1)
  const support = LANCZOS_A * filterScale
  const maxTaps = Math.ceil(support) * 2 + 2
  const start = new Int32Array(outSize)
  const count = new Int32Array(outSize)
  const weights = new Float64Array(outSize * maxTaps)
  for (let o = 0; o < outSize; o++) {
    const center = box0 + (o + 0.5) * scale
    const lo = Math.max(Math.trunc(center - support + 0.5), 0)
    const hi = Math.min(Math.trunc(center + support + 0.5), inSize)
    const n = Math.max(0, Math.min(hi - lo, maxTaps))
    let total = 0
    for (let i = 0; i < n; i++) {
      const w = lanczos((lo + i - center + 0.5) / filterScale)
      weights[o * maxTaps + i] = w
      total += w
    }
    if (total > 0) for (let i = 0; i < n; i++) weights[o * maxTaps + i] /= total
    start[o] = lo
    count[o] = total > 0 ? n : 0
  }
  return { start, count, weights, maxTaps }
}

// resizes the box region of a gray image to outWidth x outHeight (PIL resize with box=...).
// horizontal pass first, over only the source rows the vertical pass reads
export function resampleBox(
  image: GrayImage,
  box: Rect,
  outWidth: number,
  outHeight: number,
): Float32Array {
  const { width, height, data } = image
  const tx = taps(width, box.x, box.x + box.width, outWidth)
  const ty = taps(height, box.y, box.y + box.height, outHeight)
  let rowLo = height
  let rowHi = 0
  for (let o = 0; o < outHeight; o++) {
    if (ty.count[o] === 0) continue
    rowLo = Math.min(rowLo, ty.start[o])
    rowHi = Math.max(rowHi, ty.start[o] + ty.count[o])
  }
  const out = new Float32Array(outWidth * outHeight)
  if (rowHi <= rowLo) return out
  const mid = new Float32Array((rowHi - rowLo) * outWidth)
  const { start: xStart, count: xCount, weights: xWeights, maxTaps: xTaps } = tx
  for (let y = rowLo; y < rowHi; y++) {
    const src = y * width
    const dst = (y - rowLo) * outWidth
    for (let o = 0, w = 0; o < outWidth; o++, w += xTaps) {
      const s = src + xStart[o]
      const n = xCount[o]
      let sum = 0
      for (let i = 0; i < n; i++) sum += data[s + i] * xWeights[w + i]
      mid[dst + o] = sum
    }
  }
  // per output pixel over its column of taps: one store per pixel instead of one per tap
  for (let o = 0; o < outHeight; o++) {
    const n = ty.count[o]
    if (n === 0) continue
    const w = o * ty.maxTaps
    const s = (ty.start[o] - rowLo) * outWidth
    const dst = o * outWidth
    for (let x = 0; x < outWidth; x++) {
      let sum = 0
      for (let i = 0, src = s + x; i < n; i++, src += outWidth) sum += mid[src] * ty.weights[w + i]
      out[dst + x] = sum
    }
  }
  return out
}

// ---- edges ----

// normalized gradient magnitude (python _edges): [1,2,1]/4 smoothing along each axis with
// wraparound (np.roll), np.gradient central differences, hypot, then zero mean and unit std.
// edges are what the visual and thermal frames have in common
export function edges(a: Real, width: number, height: number): Float32Array {
  const n = width * height
  const v = new Float32Array(n)
  for (let y = 0; y < height; y++) {
    const up = (y === 0 ? height - 1 : y - 1) * width
    const down = (y === height - 1 ? 0 : y + 1) * width
    const row = y * width
    for (let x = 0; x < width; x++) v[row + x] = (a[up + x] + 2 * a[row + x] + a[down + x]) / 4
  }
  const s = new Float32Array(n)
  const last = width - 1
  for (let y = 0; y < height; y++) {
    const row = y * width
    if (width === 1) {
      s[row] = v[row]
      continue
    }
    s[row] = (v[row + last] + 2 * v[row] + v[row + 1]) / 4
    for (let x = 1; x < last; x++) s[row + x] = (v[row + x - 1] + 2 * v[row + x] + v[row + x + 1]) / 4
    s[row + last] = (v[row + last - 1] + 2 * v[row + last] + v[row]) / 4
  }
  const g = new Float32Array(n)
  let sum = 0
  for (let y = 0; y < height; y++) {
    const row = y * width
    // np.gradient: central differences inside, one-sided at the borders
    const y0 = y === 0 ? 0 : y - 1
    const y1 = y === height - 1 ? y : y + 1
    const up = y0 * width
    const down = y1 * width
    const yScale = y1 > y0 ? 1 / (y1 - y0) : 0
    for (let x = 0; x < width; x++) {
      const x0 = x === 0 ? 0 : x - 1
      const x1 = x === last ? x : x + 1
      const gx = x1 > x0 ? (s[row + x1] - s[row + x0]) / (x1 - x0) : 0
      const gy = (s[down + x] - s[up + x]) * yScale
      // sqrt over Math.hypot: hypot is several times slower in v8 and the range here is tame
      const m = Math.sqrt(gx * gx + gy * gy)
      g[row + x] = m
      sum += m
    }
  }
  const mean = sum / n
  let sq = 0
  for (let i = 0; i < n; i++) sq += (g[i] - mean) ** 2
  const scale = 1 / (Math.sqrt(sq / n) + EDGE_EPS)
  for (let i = 0; i < n; i++) g[i] = (g[i] - mean) * scale
  return g
}

// ---- fit ----

// searches scale and shift that best line the visual image up with the thermal frame. scores
// each candidate by correlating edge maps (FFT over shifts up to ±FIT_MARGIN thermal px)
export function fitVisual(
  temps: Float32Array,
  thermalWidth: number,
  thermalHeight: number,
  visual: GrayImage,
  scale0: number,
): FitResult {
  // one element type through the hot loops keeps v8's property access monomorphic (~2x faster)
  if (!(visual.data instanceof Float32Array)) {
    visual = { ...visual, data: Float32Array.from(visual.data) }
  }
  const margin = FIT_MARGIN
  const winWidth = thermalWidth + 2 * margin
  const winHeight = thermalHeight + 2 * margin
  const lags = 2 * margin + 1
  // fft sizes at least the window (600x720 here), so lags 0..2*margin never wrap: same as numpy's
  // circular correlation at the window size
  const padWidth = fastSize(winWidth, true)
  const padHeight = fastSize(winHeight)
  const t = edges(temps, thermalWidth, thermalHeight)
  const tf = rfft2(t, thermalWidth, thermalHeight, padWidth, padHeight)

  let best: FitResult | null = null
  const lo = scale0 * (1 - FIT_SCALE_RANGE)
  const step = (scale0 * (1 + FIT_SCALE_RANGE) - lo) / (FIT_SCALE_STEPS - 1)
  for (let i = 0; i < FIT_SCALE_STEPS; i++) {
    const scale = lo + i * step
    // oversized window: footprint plus margin on every side, at thermal resolution. the box comes
    // from visual_crop's thermal-sized math, so its height is a little short of the window's
    // (the python does the same; the final score uses an exact crop)
    const bigScale = (scale * winWidth) / thermalWidth
    const bigFit = { scale: bigScale, dx: 0, dy: 0 }
    const bigBox = footprintRect(visual.width, visual.height, bigFit, thermalWidth, thermalHeight)
    const win = edges(resampleBox(visual, bigBox, winWidth, winHeight), winWidth, winHeight)
    const wf = rfft2(win, winWidth, winHeight, padWidth, padHeight)
    // wf * conj(tf)
    for (let k = 0; k < wf.re.length; k++) {
      const ar = wf.re[k]
      const ai = wf.im[k]
      const br = tf.re[k]
      const bi = tf.im[k]
      wf.re[k] = ar * br + ai * bi
      wf.im[k] = ai * br - ar * bi
    }
    const corr = irfft2(wf, lags, lags)
    // first maximum in row-major order, like np.argmax
    let at = 0
    for (let k = 1; k < corr.length; k++) if (corr[k] > corr[at]) at = k
    const dx = (at % lags) - margin
    const dy = Math.floor(at / lags) - margin
    const box = footprintRect(visual.width, visual.height, { scale, dx, dy }, thermalWidth, thermalHeight)
    const cropPixels = resampleBox(visual, box, thermalWidth, thermalHeight)
    const crop = edges(cropPixels, thermalWidth, thermalHeight)
    let dot = 0
    for (let k = 0; k < crop.length; k++) dot += crop[k] * t[k]
    const score = dot / crop.length
    if (!best || score > best.score) best = { scale, dx, dy, score, scaleRatio: scale / scale0 }
  }
  return best!
}
