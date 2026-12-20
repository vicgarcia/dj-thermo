// lines the visual frame up with the thermal frame. ports nominal_scale / visual_crop / _edges /
// fit_visual from the old dji-thermal thermal.py: start from the focal-length ratio, then search
// scale (±10%, 21 steps) and shift (±40 thermal px, via FFT cross-correlation of edge maps).
// pure: works on pixel arrays; decoding the visual JPEG happens in align.worker.
//
// owner: workstream B. stub until then.

import type { FitResult } from '@shared/types.ts'

export type GrayImage = { width: number; height: number; data: Uint8Array | Uint8ClampedArray | Float32Array }
export type Rect = { x: number; y: number; width: number; height: number }

// thermal footprint width as a fraction of the visual width, from 35 mm-equivalent focal lengths
export function nominalScale(thermalFocal35: number, visualFocal35: number): number {
  return thermalFocal35 / visualFocal35
}

// the region of the visual frame (in visual pixels) that the thermal frame covers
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

export function fitVisual(
  _temps: Float32Array,
  _thermalWidth: number,
  _thermalHeight: number,
  _visual: GrayImage,
  _scale0: number,
): FitResult {
  throw new Error('fitVisual: not implemented (workstream B)')
}
