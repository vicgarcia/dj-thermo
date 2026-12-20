// export images: composes the visual underlay, the thermal render, an optional overlay (the
// viewer's masks and probes) and the legend into one canvas, and encodes it as PNG or R-JPEG.
// used by the viewer (one shot) and the grid (batch export).
//
// owner: workstream F. this is a minimal working version (underlay + thermal, no legend); F
// completes it. the viewer (G) only relies on the signatures.

import type { RenderSettings, ThermalFrame } from '@shared/types.ts'
import { derivedRjpeg } from '@core/rjpeg.ts'
import { renderThermal, type Selection, type SelectionStats, selectionStats } from '@core/render.ts'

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
  underlay: ImageBitmap | null
  paintOverlay?: OverlayPainter
}

// output size: `size` when given (the R-JPEG picture is always 2x the thermal frame); otherwise 2x
// with an underlay drawn, else the native thermal size
export function composeExport(input: ComposeInput, size?: { width: number; height: number }): OffscreenCanvas {
  const { frame, settings, selection, underlay } = input
  const withUnderlay = settings.underlay && underlay !== null
  const width = size?.width ?? (withUnderlay ? frame.width * 2 : frame.width)
  const height = size?.height ?? (withUnderlay ? frame.height * 2 : frame.height)

  const thermal = new OffscreenCanvas(frame.width, frame.height)
  const rgba = renderThermal(frame, settings, selection, input.stats ?? selectionStats(frame, selection))
  thermal.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), frame.width, frame.height), 0, 0)

  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')!
  if (withUnderlay) {
    context.drawImage(underlay, 0, 0, width, height)
    context.globalAlpha = settings.thermalOpacity
  }
  // keep thermal pixels crisp when scaling up
  context.imageSmoothingEnabled = false
  context.drawImage(thermal, 0, 0, width, height)
  context.globalAlpha = 1
  input.paintOverlay?.(context, width, height, width / 640)
  return canvas
}

export async function encodePng(canvas: OffscreenCanvas): Promise<Uint8Array> {
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
}

// the composed picture as the visible image of a new R-JPEG carrying the original's thermal data.
// compose at 2x the thermal frame (the camera's picture size) before calling this
export async function encodeRjpeg(canvas: OffscreenCanvas, original: Uint8Array): Promise<Uint8Array> {
  const picture = new Uint8Array(
    await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 })).arrayBuffer(),
  )
  return derivedRjpeg(original, picture)
}
