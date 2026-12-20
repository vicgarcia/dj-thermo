// temperatures -> pixels. ports the old dji-thermal viewer's colorFn / paletteIndex / render /
// histogram (static/index.html) into pure functions over typed arrays, shared by the viewer, the
// grid thumbnails (in decode.worker) and exports. no DOM: callers put the RGBA into ImageData.
//
// owner: workstream C. this file holds minimal working versions ('abs' render, linear colorbar) so
// the UI can run; C replaces them with all modes and outside styles, plus tests.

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

// thermal pixels inside the applied masks (1) or not (0); null means every pixel
export type Selection = Uint8Array | null

// the selected pixels' temperatures, sorted; the histogram, band and equalization work on these
export type SelectionStats = { sorted: Float32Array; min: number; max: number }

export function selectionStats(frame: ThermalFrame, selection: Selection): SelectionStats {
  const values = selection ? frame.temps.filter((_, i) => selection[i]) : frame.temps
  const sorted = Float32Array.from(values).sort()
  return { sorted, min: sorted[0], max: sorted[sorted.length - 1] }
}

// the band in °C for these settings: auto is the selection's full range; a fixed band is used as is
export function resolveBand(settings: RenderSettings, stats: SelectionStats): { lo: number; hi: number } {
  if (settings.band.kind === 'fixed') return { lo: settings.band.lo, hi: settings.band.hi }
  return { lo: stats.min, hi: stats.max }
}

// RGBA, width * height * 4. out-of-band and unselected pixels use settings.outside; 'clear' leaves
// alpha 0 so an underlay shows through
export function renderThermal(
  frame: ThermalFrame,
  settings: RenderSettings,
  selection: Selection,
  stats: SelectionStats = selectionStats(frame, selection),
): Uint8ClampedArray {
  // stub: linear ('abs') mapping and gray outside only
  const lut = PALETTES[settings.palette]
  const { lo, hi } = resolveBand(settings, stats)
  const span = hi - lo || 1
  const fullSpan = frame.maxC - frame.minC || 1
  const rgba = new Uint8ClampedArray(frame.width * frame.height * 4)
  for (let i = 0; i < frame.temps.length; i++) {
    const value = frame.temps[i]
    const inBand = (!selection || selection[i]) && value >= lo && value <= hi
    const color: Rgb = inBand
      ? lut[Math.max(0, Math.min(255, Math.round(((value - lo) / span) * 255)))]
      : (() => {
          const gray = Math.round(((value - frame.minC) / fullSpan) * 255)
          return [gray, gray, gray] as Rgb
        })()
    rgba[i * 4] = color[0]
    rgba[i * 4 + 1] = color[1]
    rgba[i * 4 + 2] = color[2]
    rgba[i * 4 + 3] = 255
  }
  return rgba
}

// counts of the selected pixels in `bins` equal steps between stats.min and stats.max
export function histogram(stats: SelectionStats, bins: number): Uint32Array {
  // stub: C keeps or replaces this
  const counts = new Uint32Array(bins)
  const span = stats.max - stats.min || 1
  for (const value of stats.sorted) counts[Math.min(bins - 1, Math.floor(((value - stats.min) / span) * bins))]++
  return counts
}

// the palette as the current settings apply it across [lo, hi]: `length` RGB triples from lo to hi
// (for the legend and the histogram bar colors)
export function colorbar(settings: RenderSettings, stats: SelectionStats, length: number): Uint8ClampedArray {
  // stub: linear only; C makes it follow the mode (equalized, isotherm steps)
  const lut = PALETTES[settings.palette]
  const out = new Uint8ClampedArray(length * 3)
  void stats
  for (let i = 0; i < length; i++) {
    const color = lut[Math.round((i / Math.max(1, length - 1)) * 255)]
    out.set(color, i * 3)
  }
  return out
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
  return `${stem}${mode}${overlay ? '_overlay' : ''}_${settings.palette}_${band.lo.toFixed(1)}-${band.hi.toFixed(1)}.${ext}`
}
