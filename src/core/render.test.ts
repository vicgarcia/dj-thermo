import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RENDER_SETTINGS,
  type Band,
  type OutsideStyle,
  type PaletteName,
  type RenderMode,
  type RenderSettings,
  type ThermalFrame,
} from '@shared/types.ts'
import { readBytes, THERMAL_PATH } from '../../tests/fixtures.ts'
import {
  colorbar,
  colorFn,
  exportName,
  histogram,
  histogramColors,
  PALETTES,
  paletteIndex,
  renderThermal,
  renderThermalInto,
  resolveBand,
  type Selection,
  selectionStats,
} from './render.ts'
import {
  type ReferenceState,
  referenceBar,
  referenceHistogram,
  referenceRender,
  referenceSetRange,
} from './render.reference.ts'
import { decodeThermal } from './rjpeg.ts'

const frame = decodeThermal(readBytes(THERMAL_PATH))

// a blob plus a stripe pattern, so the selection has holes and odd edges
function makeSelection(f: ThermalFrame): Uint8Array {
  const sel = new Uint8Array(f.width * f.height)
  for (let y = 0; y < f.height; y++) {
    for (let x = 0; x < f.width; x++) {
      const inBlob = (x - 300) ** 2 + (y - 250) ** 2 < 160 ** 2
      sel[y * f.width + x] = inBlob && x % 7 !== 0 ? 1 : 0
    }
  }
  return sel
}

const selection = makeSelection(frame)

// the old viewer's state for these settings, built the way it built it (updateSelection, setRange)
function referenceState(settings: RenderSettings, sel: Selection): ReferenceState {
  let tmin = Infinity
  let tmax = -Infinity
  for (const t of frame.temps) {
    if (t < tmin) tmin = t
    if (t > tmax) tmax = t
  }
  const sorted = Float32Array.from(sel ? frame.temps.filter((_, i) => sel[i]) : frame.temps).sort()
  const range = { rmin: sorted[0], rmax: sorted[sorted.length - 1] }
  const [lo, hi] =
    settings.band.kind === 'fixed'
      ? referenceSetRange(range, settings.band.lo, settings.band.hi)
      : referenceSetRange(range, range.rmin, range.rmax)
  return {
    temps: frame.temps,
    sorted,
    sel,
    tmin,
    tmax,
    lo,
    hi,
    step: settings.stepC,
    mode: settings.mode,
    lut: PALETTES[settings.palette],
    outside: settings.outside,
    w: frame.width,
    h: frame.height,
  }
}

function firstDiff(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return i
  return -1
}

const modes: RenderMode[] = ['abs', 'eq', 'iso']
const outsides: OutsideStyle[] = ['gray', 'dim', 'clear']
const palettes: Record<RenderMode, PaletteName> = { abs: 'inferno', eq: 'viridis', iso: 'turbo' }
const range = frame.maxC - frame.minC
// inside the range (where the old setRange clamp is a no-op): plain, reversed, and zero-width
const fixedBands: Band[] = [
  { kind: 'fixed', lo: frame.minC + range * 0.3, hi: frame.minC + range * 0.7 },
  { kind: 'fixed', lo: frame.minC + range * 0.6, hi: frame.minC + range * 0.2 },
  { kind: 'fixed', lo: frame.minC + range * 0.4, hi: frame.minC + range * 0.4 },
]
const bands: Band[] = [{ kind: 'auto' }, ...fixedBands]
const steps = [1, 2.5]

describe('renderThermal matches the old viewer byte for byte', () => {
  for (const mode of modes) {
    for (const outside of outsides) {
      for (const sel of [null, selection]) {
        it(`${mode} / ${outside} / ${sel ? 'selection' : 'whole frame'}`, () => {
          for (const band of bands) {
            for (const stepC of mode === 'iso' ? steps : [1]) {
              const settings: RenderSettings = {
                ...DEFAULT_RENDER_SETTINGS,
                mode,
                outside,
                band,
                stepC,
                palette: palettes[mode],
              }
              const got = renderThermal(frame, settings, sel)
              const want = referenceRender(referenceState(settings, sel))
              const at = firstDiff(got, want)
              expect(at, `band ${JSON.stringify(band)} step ${stepC} first diff at byte ${at}`).toBe(-1)
            }
          }
        })
      }
    }
  }

  it('renderThermalInto overwrites every byte of a reused buffer', () => {
    const settings = { ...DEFAULT_RENDER_SETTINGS, outside: 'clear' as const, band: fixedBands[0] }
    const out = new Uint8ClampedArray(frame.width * frame.height * 4).fill(77)
    renderThermalInto(out, frame, settings, selection)
    expect(firstDiff(out, referenceRender(referenceState(settings, selection)))).toBe(-1)
  })

  it('accepts min / max reported in float64', () => {
    const settings = { ...DEFAULT_RENDER_SETTINGS }
    const loose = { ...frame, minC: frame.minC + 1e-9, maxC: frame.maxC - 1e-9 }
    expect(firstDiff(renderThermal(loose, settings, null), renderThermal(frame, settings, null))).toBe(-1)
  })

  it('renders 640x512 in a few ms', () => {
    const stats = selectionStats(frame, null)
    const out = new Uint8ClampedArray(frame.width * frame.height * 4)
    for (const mode of modes) {
      const settings = { ...DEFAULT_RENDER_SETTINGS, mode }
      for (let i = 0; i < 3; i++) renderThermalInto(out, frame, settings, null, stats)
      const runs = 10
      const start = performance.now()
      for (let i = 0; i < runs; i++) renderThermalInto(out, frame, settings, null, stats)
      const ms = (performance.now() - start) / runs
      // typically 1–3 ms; the bound is loose so slow ci machines don't flake
      expect(ms, `${mode} took ${ms.toFixed(2)} ms`).toBeLessThan(25)
    }
  })
})

describe('resolveBand', () => {
  const stats = selectionStats(frame, null)
  const withBand = (band: Band) => ({ ...DEFAULT_RENDER_SETTINGS, band })

  it('auto is the selection range', () => {
    const sel = selectionStats(frame, selection)
    expect(resolveBand(withBand({ kind: 'auto' }), sel)).toEqual({ lo: sel.min, hi: sel.max, empty: false })
  })

  it('orders fixed bands like setRange, which never clamps inside the range', () => {
    for (const band of fixedBands) {
      if (band.kind !== 'fixed') continue
      const [lo, hi] = referenceSetRange({ rmin: stats.min, rmax: stats.max }, band.lo, band.hi)
      expect(resolveBand(withBand(band), stats)).toEqual({ lo, hi, empty: false })
    }
  })

  it('keeps a partly out-of-range fixed band as given', () => {
    const band: Band = { kind: 'fixed', lo: frame.maxC + 20, hi: frame.minC + range * 0.5 }
    expect(resolveBand(withBand(band), stats)).toEqual({
      lo: frame.minC + range * 0.5,
      hi: frame.maxC + 20,
      empty: false,
    })
  })

  it('marks a band outside the range empty and renders everything outside', () => {
    const band: Band = { kind: 'fixed', lo: frame.maxC + 10, hi: frame.maxC + 5 }
    const settings = withBand(band)
    expect(resolveBand(settings, stats)).toEqual({ lo: frame.maxC + 5, hi: frame.maxC + 10, empty: true })
    const got = renderThermal(frame, settings, null, stats)
    const allOutside = renderThermal(frame, settings, new Uint8Array(frame.width * frame.height))
    expect(firstDiff(got, allOutside)).toBe(-1)
  })

  it('handles an empty selection', () => {
    const none = selectionStats(frame, new Uint8Array(frame.width * frame.height))
    expect(none.sorted.length).toBe(0)
    expect(resolveBand(withBand({ kind: 'auto' }), none).empty).toBe(true)
    const rgba = renderThermal(frame, { ...DEFAULT_RENDER_SETTINGS, outside: 'clear' }, null, none)
    expect(rgba.every((b) => b === 0)).toBe(true)
  })
})

describe('fixed bands are comparable across frames', () => {
  // a band reaching 20 °C past the hottest pixel, and a second frame with a narrower range (the top
  // half of the temperatures flattened), so clamping would stretch the palette differently in each
  const lo = frame.minC + range * 0.3
  const hi = frame.maxC + 20
  const band: Band = { kind: 'fixed', lo, hi }
  const mid = Math.fround(frame.minC + range * 0.5)
  const narrow: ThermalFrame = { ...frame, temps: frame.temps.map((t) => Math.min(t, mid)), maxC: mid }

  it('maps colors over the full requested band, as the old color logic would', () => {
    for (const mode of modes) {
      for (const outside of outsides) {
        const settings = { ...DEFAULT_RENDER_SETTINGS, mode, outside, band, stepC: 2.5, palette: palettes[mode] }
        // the old render with lo / hi set directly (bypassing setRange's clamp)
        const want = referenceRender({ ...referenceState(settings, null), lo, hi })
        expect(firstDiff(renderThermal(frame, settings, null), want), `${mode} / ${outside}`).toBe(-1)
      }
    }
  })

  it('gives the same temperature the same palette index in frames with different ranges', () => {
    const settings = { ...DEFAULT_RENDER_SETTINGS, band }
    const wide = paletteIndex(settings, selectionStats(frame, null))
    const tight = paletteIndex(settings, selectionStats(narrow, null))
    for (const t of [lo, lo + 1, (lo + mid) / 2, mid]) {
      expect(tight(t)).toBe(wide(t))
      expect(wide(t)).toBe(Math.round(((t - lo) / (hi - lo)) * 255))
    }
    // and the renders agree on every pixel both frames have in band
    const a = renderThermal(frame, settings, null)
    const b = renderThermal(narrow, settings, null)
    let compared = 0
    for (let i = 0; i < frame.temps.length; i++) {
      if (frame.temps[i] < lo || frame.temps[i] > mid) continue
      compared++
      if (a[i * 4] !== b[i * 4] || a[i * 4 + 1] !== b[i * 4 + 1] || a[i * 4 + 2] !== b[i * 4 + 2]) {
        expect.fail(`pixel ${i} differs`)
      }
    }
    expect(compared).toBeGreaterThan(1000)
  })

  it('colorbar spans the full requested band', () => {
    const settings = { ...DEFAULT_RENDER_SETTINGS, band }
    const bar = colorbar(settings, selectionStats(narrow, null), 256)
    const want = referenceBar({ ...referenceState(settings, null), lo, hi })
    expect(firstDiff(bar, want)).toBe(-1)
  })
})

describe('histogram', () => {
  for (const sel of [null, selection]) {
    it(`matches the old counts (${sel ? 'selection' : 'whole frame'})`, () => {
      const stats = selectionStats(frame, sel)
      const counts = histogram(stats, 256)
      expect(Array.from(counts)).toEqual(Array.from(referenceHistogram(stats.sorted, 256)))
      expect(counts.reduce((a, b) => a + b, 0)).toBe(stats.sorted.length)
    })
  }

  it('colors bars by the band, with a fixed gray for clear', () => {
    const stats = selectionStats(frame, null)
    const settings = { ...DEFAULT_RENDER_SETTINGS, outside: 'clear' as const, band: fixedBands[0] }
    const colors = histogramColors(settings, stats, 256)
    expect(Array.from(colors.subarray(0, 3))).toEqual([70, 70, 70])
    const color = colorFn(settings, stats)
    const binW = (stats.max - stats.min) / 256
    const mid = color(stats.min + 128.5 * binW, 0)
    expect(Array.from(colors.subarray(128 * 3, 129 * 3))).toEqual(mid)
  })
})

describe('colorbar', () => {
  for (const mode of modes) {
    it(`follows ${mode} like the old drawBar`, () => {
      for (const band of bands) {
        for (const sel of [null, selection]) {
          const settings = { ...DEFAULT_RENDER_SETTINGS, mode, band, stepC: 2.5, palette: palettes[mode] }
          const got = colorbar(settings, selectionStats(frame, sel), 256)
          expect(firstDiff(got, referenceBar(referenceState(settings, sel)))).toBe(-1)
        }
      }
    })
  }

  it('shows isotherm steps as flat runs', () => {
    const settings = { ...DEFAULT_RENDER_SETTINGS, mode: 'iso' as const, stepC: 5 }
    const bar = colorbar(settings, selectionStats(frame, null), 256)
    const distinct = new Set<string>()
    for (let i = 0; i < 256; i++) distinct.add(bar.subarray(i * 3, i * 3 + 3).join())
    expect(distinct.size).toBeLessThanOrEqual(Math.ceil(range / 5) + 1)
  })
})

describe('exportName', () => {
  const name = 'DJI_20260920110418_0005_T_wp06.JPG'
  const band = { lo: 12.345, hi: 40.05 }
  const cases: [Partial<RenderSettings>, boolean, 'png' | 'JPG', string][] = [
    [{}, false, 'png', 'DJI_20260920110418_0005_T_wp06_inferno_12.3-40.0.png'],
    [{ mode: 'eq', palette: 'viridis' }, true, 'png', 'DJI_20260920110418_0005_T_wp06_equalized_overlay_viridis_12.3-40.0.png'],
    [{ mode: 'iso', stepC: 2.5, palette: 'turbo' }, false, 'JPG', 'DJI_20260920110418_0005_T_wp06_iso2.5_turbo_12.3-40.0.JPG'],
    [{ mode: 'iso', stepC: 1, palette: 'Spectral_r' }, true, 'JPG', 'DJI_20260920110418_0005_T_wp06_iso1_overlay_Spectral_r_12.3-40.0.JPG'],
  ]
  for (const [overrides, overlay, ext, want] of cases) {
    it(want, () => {
      expect(exportName(name, { ...DEFAULT_RENDER_SETTINGS, ...overrides }, band, overlay, ext)).toBe(want)
    })
  }

  it('strips .jpeg in any case and formats negatives like toFixed', () => {
    expect(exportName('a.JPEG', DEFAULT_RENDER_SETTINGS, { lo: -0.04, hi: 0.25 }, false, 'png')).toBe(
      'a_inferno_-0.0-0.3.png',
    )
  })
})
