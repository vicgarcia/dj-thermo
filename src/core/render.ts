// temperatures -> pixels. ports the old dji-thermal viewer's colorFn / paletteIndex / render /
// histogram / drawBar / exportName (static/index.html) into pure functions over typed arrays, shared
// by the viewer, the grid thumbnails (in decode.worker) and exports. no DOM: callers put the RGBA
// into ImageData. render.test.ts checks every mode and outside style byte for byte against a copy
// of the old code (render.reference.ts).

import type { OutsideStyle, PaletteName, RenderSettings, ThermalFrame } from '@shared/types.ts'
import palettesJson from './palettes.json'

export type Rgb = [number, number, number]
// 256 entries, generated from matplotlib by scripts/goldens.py
export type Lut = Rgb[]

export const PALETTES = palettesJson as Record<PaletteName, Lut>

export const PALETTE_LABELS: Record<PaletteName, string> = {
  inferno: 'Inferno',
  viridis: 'Viridis',
  turbo: 'Turbo',
  coolwarm: 'Cool Warm',
  Spectral_r: 'Spectral',
  gray: 'White Hot',
  gray_r: 'Black Hot',
}

export const OUTSIDE_LABELS: Record<OutsideStyle, string> = {
  gray: 'Grayscale',
  dim: 'Dimmed grayscale',
  clear: 'Transparent',
}

// the old viewer's histogram resolution
export const HIST_BINS = 256
// fine bins of the in-band cdf used by 'eq' mode
const EQ_BINS = 4096
const LUT_MAX = 255
// 'dim' outside style: gray squeezed into 30..119 so the band stands out
const DIM_BASE = 30
const DIM_SCALE = 0.35
// histogram bars that would be transparent ('clear' outside) are drawn in this gray
const CLEAR_BAR_RGB: Rgb = [70, 70, 70]
const OPAQUE = 0xff000000

// thermal pixels inside the applied masks (1) or not (0); null means every pixel
export type Selection = Uint8Array | null

// the selected pixels' temperatures, sorted; the histogram, band and equalization work on these.
// min / max are NaN when nothing is selected
export type SelectionStats = { sorted: Float32Array; min: number; max: number }

// a band in °C. empty: no selected pixel can fall in it (a fixed band outside the image's range, or
// nothing selected), so every pixel gets the outside style
export type ResolvedBand = { lo: number; hi: number; empty: boolean }

export function selectionStats(frame: ThermalFrame, selection: Selection): SelectionStats {
  const { temps } = frame
  let sorted: Float32Array
  if (selection) {
    let count = 0
    for (let i = 0; i < temps.length; i++) if (selection[i]) count++
    sorted = new Float32Array(count)
    let at = 0
    for (let i = 0; i < temps.length; i++) if (selection[i]) sorted[at++] = temps[i]
  } else {
    sorted = temps.slice()
  }
  sorted.sort()
  const empty = sorted.length === 0
  return { sorted, min: empty ? NaN : sorted[0], max: empty ? NaN : sorted[sorted.length - 1] }
}

// auto: the selection's full range. fixed: clamped into the selection's range and ordered, exactly
// as the old setRange did (the viewer's sliders can't leave that range either).
//
// batch use: a fixed band that doesn't overlap an image's range at all would clamp to a single
// edge value and color the hottest (or coldest) pixel with the bottom of the palette, which reads
// as a real finding. instead such a band is empty: lo / hi stay as requested (for labels and the
// export name) and the whole image gets the outside style, i.e. "nothing in this band"
export function resolveBand(settings: RenderSettings, stats: SelectionStats): ResolvedBand {
  const { band } = settings
  const none = Number.isNaN(stats.min)
  if (band.kind === 'auto') return { lo: stats.min, hi: stats.max, empty: none }
  const want = band.lo <= band.hi ? [band.lo, band.hi] : [band.hi, band.lo]
  if (none || want[1] < stats.min || want[0] > stats.max) return { lo: want[0], hi: want[1], empty: true }
  let lo = Math.max(stats.min, Math.min(band.lo, stats.max))
  let hi = Math.max(stats.min, Math.min(band.hi, stats.max))
  if (lo > hi) [lo, hi] = [hi, lo]
  return { lo, hi, empty: false }
}

// ---- in-band value -> palette index ----

const MODE_ABS = 0
const MODE_EQ = 1
const MODE_ISO = 2

// everything paletteIndex needs, built once per render so the per-pixel path has no closures
type BandMap = {
  mode: number
  lo: number
  hi: number
  span: number // hi - lo, or 1 when they're equal (as the old viewer)
  step: number
  cdf: Float64Array | null
  total: number
}

function bandMap(settings: RenderSettings, stats: SelectionStats, band: ResolvedBand): BandMap {
  const { lo, hi } = band
  const span = hi - lo || 1
  // an empty band has no in-band pixels to equalize, so its colorbar falls back to linear
  const mode = settings.mode === 'iso' ? MODE_ISO : settings.mode === 'eq' && !band.empty ? MODE_EQ : MODE_ABS
  // a non-positive step would make every index NaN
  const step = settings.stepC > 0 ? settings.stepC : 1
  let cdf: Float64Array | null = null
  let total = 1
  if (mode === MODE_EQ) {
    // the in-band cdf, counted over [lo, lo + span] like the old viewer (so lo == hi counts a 1 °C
    // window); arithmetic order is kept so results match it bit for bit
    cdf = new Float64Array(EQ_BINS + 1)
    const { sorted } = stats
    const top = lo + span
    for (let k = 0; k < sorted.length; k++) {
      const v = sorted[k]
      if (v >= lo && v <= top) cdf[Math.min(EQ_BINS - 1, (((v - lo) / span) * EQ_BINS) | 0) + 1]++
    }
    for (let i = 1; i <= EQ_BINS; i++) cdf[i] += cdf[i - 1]
    total = cdf[EQ_BINS] || 1
  }
  return { mode, lo, hi, span, step, cdf, total }
}

function clampIndex(t: number): number {
  return Math.max(0, Math.min(LUT_MAX, Math.round(t * LUT_MAX)))
}

// small and monomorphic, so the jit inlines it into the render loop
function paletteIndexOf(map: BandMap, v: number): number {
  if (map.mode === MODE_ABS) return clampIndex((v - map.lo) / map.span)
  if (map.mode === MODE_ISO) {
    // color of the step's center
    const s = map.step
    return clampIndex(((Math.floor(v / s) + 0.5) * s - map.lo) / map.span)
  }
  const cdf = map.cdf!
  const x = ((v - map.lo) / map.span) * EQ_BINS
  const i = Math.min(EQ_BINS - 1, x | 0)
  return clampIndex((cdf[i] + (cdf[i + 1] - cdf[i]) * (x - i)) / map.total)
}

// in-band value -> 0–255 palette index for the settings' mode (the old paletteIndex)
export function paletteIndex(settings: RenderSettings, stats: SelectionStats): (tempC: number) => number {
  const map = bandMap(settings, stats, resolveBand(settings, stats))
  return (tempC) => paletteIndexOf(map, tempC)
}

// the old colorFn: tempC -> palette color when in band, else the outside style applied to `gray`
// (0–255, the pixel's place in the frame-wide range), or null for 'clear'. for hover readouts and
// anything else that colors single values; renderThermal doesn't call it per pixel
export function colorFn(settings: RenderSettings, stats: SelectionStats): (tempC: number, gray: number) => Rgb | null {
  const lut = PALETTES[settings.palette]
  const band = resolveBand(settings, stats)
  const map = bandMap(settings, stats, band)
  const lo = band.empty ? Infinity : band.lo
  const hi = band.empty ? -Infinity : band.hi
  const outside = settings.outside
  return (tempC, gray) => {
    if (tempC >= lo && tempC <= hi) return lut[paletteIndexOf(map, tempC)]
    if (outside === 'gray') return [gray, gray, gray]
    if (outside === 'dim') {
      const d = (DIM_BASE + gray * DIM_SCALE) | 0
      return [d, d, d]
    }
    return null
  }
}

// ---- rendering ----

// palettes packed as little-endian RGBA words (alpha 255), so a pixel is one store
const packedLuts = new Map<PaletteName, Uint32Array>()

function packedLut(name: PaletteName): Uint32Array {
  let packed = packedLuts.get(name)
  if (!packed) {
    packed = new Uint32Array(LUT_MAX + 1)
    PALETTES[name].forEach(([r, g, b], i) => (packed![i] = (OPAQUE | (b << 16) | (g << 8) | r) >>> 0))
    packedLuts.set(name, packed)
  }
  return packed
}

// outside-style color for each 0–255 gray, as packed words ('clear' is all zeros)
const outsideLuts = new Map<OutsideStyle, Uint32Array>()

function outsideLut(style: OutsideStyle): Uint32Array {
  let packed = outsideLuts.get(style)
  if (!packed) {
    packed = new Uint32Array(LUT_MAX + 1)
    if (style !== 'clear') {
      for (let g = 0; g <= LUT_MAX; g++) {
        const d = style === 'dim' ? (DIM_BASE + g * DIM_SCALE) | 0 : g
        packed[g] = (OPAQUE | (d << 16) | (d << 8) | d) >>> 0
      }
    }
    outsideLuts.set(style, packed)
  }
  return packed
}

// RGBA, width * height * 4. out-of-band and unselected pixels use settings.outside; 'clear' leaves
// them all zero (alpha 0) so an underlay shows through
export function renderThermal(
  frame: ThermalFrame,
  settings: RenderSettings,
  selection: Selection,
  stats: SelectionStats = selectionStats(frame, selection),
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(frame.width * frame.height * 4)
  renderThermalInto(out, frame, settings, selection, stats)
  return out
}

// renderThermal into a caller's buffer (width * height * 4, 4-byte aligned), every byte written,
// so a viewer or worker can reuse one buffer across renders
export function renderThermalInto(
  out: Uint8ClampedArray,
  frame: ThermalFrame,
  settings: RenderSettings,
  selection: Selection,
  stats: SelectionStats = selectionStats(frame, selection),
): void {
  const { temps } = frame
  const n = frame.width * frame.height
  if (out.length !== n * 4) throw new Error(`render buffer is ${out.length} bytes, expected ${n * 4}`)
  const words = new Uint32Array(out.buffer, out.byteOffset, n)
  const lut = packedLut(settings.palette)
  const grays = outsideLut(settings.outside)
  const band = resolveBand(settings, stats)
  const map = bandMap(settings, stats, band)
  const lo = band.empty ? Infinity : band.lo
  const hi = band.empty ? -Infinity : band.hi
  // the old viewer took min / max over the float32 temps; fround keeps that true even if a decoder
  // reports them in float64
  const tmin = Math.fround(frame.minC)
  const tspan = Math.fround(frame.maxC) - tmin || 1
  for (let i = 0; i < n; i++) {
    const v = temps[i]
    // pixels outside the selection count as out of band
    if (v >= lo && v <= hi && (selection === null || selection[i] !== 0)) {
      words[i] = lut[paletteIndexOf(map, v)]
    } else {
      const g = Math.round(((v - tmin) / tspan) * LUT_MAX)
      words[i] = grays[g < 0 ? 0 : g > LUT_MAX ? LUT_MAX : g]
    }
  }
}

// counts of the selected pixels in `bins` equal steps between stats.min and stats.max (the old
// drawHistogram's binning)
export function histogram(stats: SelectionStats, bins: number = HIST_BINS): Uint32Array {
  const counts = new Uint32Array(bins)
  const { sorted, min, max } = stats
  const binW = (max - min) / bins || 1
  for (let k = 0; k < sorted.length; k++) counts[Math.min(bins - 1, ((sorted[k] - min) / binW) | 0)]++
  return counts
}

// each histogram bar's color as the old drawHistogram picked it: the bin center through colorFn,
// with out-of-band bars in the outside style (gray by bin position) or a fixed gray for 'clear'.
// `bins` RGB triples
export function histogramColors(settings: RenderSettings, stats: SelectionStats, bins: number = HIST_BINS): Uint8ClampedArray {
  const color = colorFn(settings, stats)
  const binW = (stats.max - stats.min) / bins || 1
  const out = new Uint8ClampedArray(bins * 3)
  for (let i = 0; i < bins; i++) {
    const rgb = color(stats.min + (i + 0.5) * binW, Math.round((i / Math.max(1, bins - 1)) * LUT_MAX))
    out.set(rgb ?? CLEAR_BAR_RGB, i * 3)
  }
  return out
}

// the palette as the current settings apply it across [lo, hi]: `length` RGB triples from lo to hi,
// sampled at pixel centers linearly in °C, so equalization and isotherm steps show (the old drawBar,
// which used length 256). for the legend
export function colorbar(settings: RenderSettings, stats: SelectionStats, length: number): Uint8ClampedArray {
  const lut = PALETTES[settings.palette]
  const band = resolveBand(settings, stats)
  const map = bandMap(settings, stats, band)
  const span = band.hi - band.lo
  const out = new Uint8ClampedArray(length * 3)
  for (let i = 0; i < length; i++) {
    // samples are always in band, so unlike drawBar there's no outside style to pass a gray to
    out.set(lut[paletteIndexOf(map, band.lo + ((i + 0.5) / length) * span)], i * 3)
  }
  return out
}

// the old viewer's fmt(v, d): '?' for a missing value, else fixed decimals
function fmt(value: number | null | undefined, digits = 2): string {
  return value == null ? '?' : (+value).toFixed(digits)
}

// the export file name, as the old viewer built it:
// <stem>[_equalized|_iso<step>][_overlay]_<palette>_<lo>-<hi>.<ext>
export function exportName(
  sourceName: string,
  settings: RenderSettings,
  band: { lo: number; hi: number },
  overlay: boolean,
  ext: 'png' | 'JPG',
): string {
  const mode = settings.mode === 'eq' ? '_equalized' : settings.mode === 'iso' ? `_iso${settings.stepC}` : ''
  const stem = sourceName.replace(/\.jpe?g$/i, '')
  return `${stem}${mode}${overlay ? '_overlay' : ''}_${settings.palette}_${fmt(band.lo, 1)}-${fmt(band.hi, 1)}.${ext}`
}
