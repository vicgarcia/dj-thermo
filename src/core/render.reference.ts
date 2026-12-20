// TEST-ONLY reference oracle: a near-literal copy of the old dji-thermal viewer's colorFn,
// paletteIndex, render, drawHistogram (counts) and drawBar (static/index.html), so render.test.ts
// can assert core/render is byte-identical to it. only the test imports this file, so it never
// reaches the app bundle. keep it dumb and faithful; do not optimize or reuse core/render here.

import type { Lut, Rgb } from './render.ts'

// the bits of the old viewer's `state` and form controls these functions read
export type ReferenceState = {
  temps: Float32Array
  sorted: Float32Array
  sel: Uint8Array | null
  tmin: number
  tmax: number
  lo: number
  hi: number
  step: number
  mode: 'abs' | 'eq' | 'iso'
  lut: Lut
  outside: 'gray' | 'dim' | 'clear'
  w: number
  h: number
}

type Color = (v: number, g: number) => Rgb | null

export function referenceColorFn(state: ReferenceState): Color {
  const lut = state.lut
  const { lo, hi } = state, span = hi - lo || 1
  const idx = referencePaletteIndex(state, lo, span), mode = state.outside
  return (v, g) => {
    if (v >= lo && v <= hi) return lut[idx(v)]
    switch (mode) {
      case 'gray': return [g, g, g]
      case 'dim': { const d = 30 + (g * 0.35) | 0; return [d, d, d] }
      case 'clear': return null
    }
  }
}

function referencePaletteIndex(state: ReferenceState, lo: number, span: number): (v: number) => number {
  const clamp = (t: number) => Math.max(0, Math.min(255, Math.round(t * 255)))
  if (state.mode === 'iso') {
    const s = state.step
    return (v) => clamp(((Math.floor(v / s) + 0.5) * s - lo) / span)
  }
  if (state.mode === 'eq') {
    const N = 4096, cdf = new Float64Array(N + 1)
    for (const v of state.sorted) if (v >= lo && v <= lo + span) cdf[Math.min(N - 1, ((v - lo) / span * N) | 0) + 1]++
    for (let i = 1; i <= N; i++) cdf[i] += cdf[i - 1]
    const total = cdf[N] || 1
    return (v) => {
      const x = (v - lo) / span * N, i = Math.min(N - 1, x | 0)
      return clamp((cdf[i] + (cdf[i + 1] - cdf[i]) * (x - i)) / total)
    }
  }
  return (v) => clamp((v - lo) / span)
}

export function referenceRender(state: ReferenceState): Uint8ClampedArray {
  const color = referenceColorFn(state), { temps, tmin, sel } = state, tspan = state.tmax - tmin || 1
  const px = new Uint8ClampedArray(state.w * state.h * 4)
  for (let i = 0; i < temps.length; i++) {
    const c = color(sel && !sel[i] ? NaN : temps[i], Math.round((temps[i] - tmin) / tspan * 255))
    if (!c) continue
    px[i * 4] = c[0]; px[i * 4 + 1] = c[1]; px[i * 4 + 2] = c[2]; px[i * 4 + 3] = 255
  }
  return px
}

export function referenceHistogram(sorted: Float32Array, bins: number): Uint32Array {
  const min = sorted[0], max = sorted[sorted.length - 1], binW = (max - min) / bins || 1
  const counts = new Uint32Array(bins)
  for (const v of sorted) counts[Math.min(bins - 1, ((v - min) / binW) | 0)]++
  return counts
}

// the 256-px colorbar strip as RGB triples
export function referenceBar(state: ReferenceState): Uint8ClampedArray {
  const color = referenceColorFn(state), span = state.hi - state.lo
  const out = new Uint8ClampedArray(256 * 3)
  for (let i = 0; i < 256; i++) out.set(color(state.lo + (i + 0.5) / 256 * span, 128)!, i * 3)
  return out
}

// the old setRange clamp, applied to a requested band
export function referenceSetRange(state: { rmin: number; rmax: number }, lo: number, hi: number): [number, number] {
  lo = Math.max(state.rmin, Math.min(lo, state.rmax))
  hi = Math.max(state.rmin, Math.min(hi, state.rmax))
  if (lo > hi) [lo, hi] = [hi, lo]
  return [lo, hi]
}
