// how a single °C value is colored under the current settings, for the histogram bars and the
// legend. the in-band colors come from core/render's colorbar, so they follow the mode (linear,
// equalized, isotherm steps) exactly as renderThermal does; the out-of-band styles match the old
// viewer's colorFn.

import type { RenderSettings } from '@shared/types.ts'
import { colorbar, type SelectionStats } from '@core/render.ts'
import { fmt } from './format.ts'
import type { Context2d } from './probes.ts'

export type Rgb = [number, number, number]
// v in °C, gray a 0–255 level used out of band; null means transparent
export type ColorFn = (value: number, gray: number) => Rgb | null

const BAR_LENGTH = 1024 // colorbar samples across the band; plenty for a 110 px histogram
const DIM_BASE = 30
const DIM_SCALE = 0.35

export function colorFn(settings: RenderSettings, stats: SelectionStats, band: { lo: number; hi: number }): ColorFn {
  const bar = colorbar(settings, stats, BAR_LENGTH)
  const { lo, hi } = band
  const span = hi - lo || 1
  return (value, gray) => {
    if (value >= lo && value <= hi) {
      const i = Math.max(0, Math.min(BAR_LENGTH - 1, Math.round(((value - lo) / span) * (BAR_LENGTH - 1))))
      return [bar[i * 3], bar[i * 3 + 1], bar[i * 3 + 2]]
    }
    if (settings.outside === 'gray') return [gray, gray, gray]
    if (settings.outside === 'dim') {
      const dim = (DIM_BASE + gray * DIM_SCALE) | 0
      return [dim, dim, dim]
    }
    return null
  }
}

export const LEGEND_SAMPLES = 256

// horizontal colorbar in the lower-right corner. k scales it: device pixel ratio on screen,
// proportional to the image size in exports. bar: LEGEND_SAMPLES rgb triples from lo to hi
export function paintLegend(
  o: Context2d,
  bar: Uint8ClampedArray,
  band: { lo: number; hi: number },
  width: number,
  height: number,
  k: number,
  crisp: boolean,
) {
  const pad = 6 * k
  const barWidth = 160 * k
  const barHeight = 8 * k
  const fontSize = 10 * k
  const margin = 10 * k
  const boxWidth = barWidth + 2 * pad
  const boxHeight = pad + barHeight + 4 * k + fontSize + pad
  const x0 = width - boxWidth - margin
  const y0 = height - boxHeight - margin
  const samples = bar.length / 3
  const strip = new OffscreenCanvas(samples, 1)
  const rgba = new Uint8ClampedArray(samples * 4)
  for (let i = 0; i < samples; i++) {
    rgba.set(bar.subarray(i * 3, i * 3 + 3), i * 4)
    rgba[i * 4 + 3] = 255
  }
  strip.getContext('2d')!.putImageData(new ImageData(rgba, samples, 1), 0, 0)

  o.save()
  o.fillStyle = 'rgba(0,0,0,.6)'
  o.beginPath()
  o.roundRect(x0, y0, boxWidth, boxHeight, 4 * k)
  o.fill()
  // keep isotherm steps crisp
  o.imageSmoothingEnabled = !crisp
  o.drawImage(strip, x0 + pad, y0 + pad, barWidth, barHeight)
  o.font = `${fontSize}px ui-monospace, Menlo, monospace`
  o.fillStyle = '#e6e6e6'
  o.textBaseline = 'top'
  const textY = y0 + pad + barHeight + 4 * k
  o.textAlign = 'left'
  o.fillText(`${fmt(band.lo, 1)} °C`, x0 + pad, textY)
  o.textAlign = 'right'
  o.fillText(`${fmt(band.hi, 1)} °C`, x0 + pad + barWidth, textY)
  o.restore()
}
