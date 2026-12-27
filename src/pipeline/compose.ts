// export images: composes the visual underlay, the thermal render, an optional overlay (the
// viewer's masks and probes) and the legend into one canvas. used by the viewer (one shot, and
// paintLegend for its on-screen legend) and by renderShot (batch export). the canvases come from a
// Raster, so nothing here needs a browser.

import type { RenderSettings, ThermalFrame } from '@shared/types.ts'
import {
  colorbar,
  renderThermal,
  resolveBand,
  type Selection,
  type SelectionStats,
  selectionStats,
} from '@core/render.ts'
import { MONO_FONT } from './fonts.ts'
import type { Picture, Raster } from './raster.ts'

export type OverlayPainter = (
  context: OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  scale: number, // output px per 640-wide thermal frame px / 2, as the old viewer's k = width / 640
) => void

export type ComposeInput = {
  frame: ThermalFrame
  settings: RenderSettings
  selection: Selection
  stats?: SelectionStats
  // the aligned visual footprint (1280x1024), drawn when settings.underlay is on
  underlay: Picture | null
  paintOverlay?: OverlayPainter
}

// any 2d context the legend can paint on: an export canvas or the viewer's on-screen canvas
export type Context2d = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

// the legend's colorbar is sampled at this many steps from lo to hi, then stretched
const LEGEND_BAR_STEPS = 256
// legend geometry at scale 1, as in the old viewer
const LEGEND = { pad: 6, barWidth: 160, barHeight: 8, fontSize: 10, margin: 10, gap: 4, radius: 4 }
const LEGEND_FONT = MONO_FONT

// output size: 2x the thermal frame with an underlay drawn (the underlay's own size), else the
// native thermal size
export function composeExport(raster: Raster, input: ComposeInput): OffscreenCanvas {
  const { frame, settings, selection, underlay } = input
  const withUnderlay = settings.underlay && underlay !== null
  const width = withUnderlay ? frame.width * 2 : frame.width
  const height = withUnderlay ? frame.height * 2 : frame.height
  const stats = input.stats ?? selectionStats(frame, selection)

  const rgba = renderThermal(frame, settings, selection, stats)
  const thermal = fromRgba(raster, rgba, frame.width, frame.height)

  const canvas = raster.createCanvas(width, height)
  const context = canvas.getContext('2d')!
  if (withUnderlay) {
    context.drawImage(underlay, 0, 0, width, height)
    context.globalAlpha = settings.thermalOpacity
  }
  // keep thermal pixels crisp when scaling up
  context.imageSmoothingEnabled = false
  context.drawImage(thermal, 0, 0, width, height)
  context.globalAlpha = 1
  context.imageSmoothingEnabled = true
  input.paintOverlay?.(context, width, height, width / 640)
  if (settings.legend) paintLegend(raster, context, width, height, width / 640, settings, stats)
  return canvas
}

// the palette from lo to hi as the settings render it, as a LEGEND_BAR_STEPS x 1 canvas
export function legendBar(raster: Raster, settings: RenderSettings, stats: SelectionStats): OffscreenCanvas {
  const rgb = colorbar(settings, stats, LEGEND_BAR_STEPS)
  const rgba = new Uint8ClampedArray(LEGEND_BAR_STEPS * 4)
  for (let i = 0; i < LEGEND_BAR_STEPS; i++) {
    rgba.set(rgb.subarray(i * 3, i * 3 + 3), i * 4)
    rgba[i * 4 + 3] = 255
  }
  return fromRgba(raster, rgba, LEGEND_BAR_STEPS, 1)
}

function fromRgba(raster: Raster, rgba: Uint8ClampedArray, width: number, height: number): OffscreenCanvas {
  const canvas = raster.createCanvas(width, height)
  const context = canvas.getContext('2d')!
  const image = context.createImageData(width, height)
  image.data.set(rgba)
  context.putImageData(image, 0, 0)
  return canvas
}

// horizontal colorbar with the band's ends in °C, in the lower-right corner. `scale` sizes it:
// the device pixel ratio on screen, width / 640 in exports (as the old viewer's paintLegend)
export function paintLegend(
  raster: Raster,
  context: Context2d,
  width: number,
  height: number,
  scale: number,
  settings: RenderSettings,
  stats: SelectionStats,
): void {
  const { lo, hi } = resolveBand(settings, stats)
  const pad = LEGEND.pad * scale
  const barWidth = LEGEND.barWidth * scale
  const barHeight = LEGEND.barHeight * scale
  const fontSize = LEGEND.fontSize * scale
  const margin = LEGEND.margin * scale
  const gap = LEGEND.gap * scale
  const boxWidth = barWidth + 2 * pad
  const boxHeight = pad + barHeight + gap + fontSize + pad
  const x0 = width - boxWidth - margin
  const y0 = height - boxHeight - margin

  context.save()
  context.fillStyle = 'rgba(0, 0, 0, 0.6)'
  context.beginPath()
  context.roundRect(x0, y0, boxWidth, boxHeight, LEGEND.radius * scale)
  context.fill()
  // keep isotherm steps crisp; smooth the continuous modes
  context.imageSmoothingEnabled = settings.mode !== 'iso'
  context.drawImage(legendBar(raster, settings, stats), x0 + pad, y0 + pad, barWidth, barHeight)
  context.font = `${fontSize}px ${LEGEND_FONT}`
  context.fillStyle = '#e6e6e6'
  context.textBaseline = 'top'
  const textY = y0 + pad + barHeight + gap
  context.textAlign = 'left'
  context.fillText(`${lo.toFixed(1)} °C`, x0 + pad, textY)
  context.textAlign = 'right'
  context.fillText(`${hi.toFixed(1)} °C`, x0 + pad + barWidth, textY)
  context.restore()
}
