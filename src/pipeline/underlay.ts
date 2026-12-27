// aligns a visual frame to its thermal frame and cuts out the underlay. one jpeg decode, straight
// to the size the underlay needs; the fit runs on a further downscale of that (core/align
// fitVisualWidth).

import type { FitResult } from '@shared/types.ts'
import {
  FIT_SCALE_RANGE,
  fitVisual,
  fitVisualWidth,
  footprintRect,
  nominalScale,
  resampleBox,
} from '@core/align.ts'
import { pictureSize, readExif } from '@core/exif.ts'
import { headerSegments } from '@core/jpeg.ts'
import { type Picture, type Raster, release } from './raster.ts'

// footprint of the visual frame at the camera's own picture size: 2x the thermal frame
export const UNDERLAY_SCALE = 2

// visual px per underlay px at the smallest searched scale; 1 keeps the underlay as sharp as the
// visual frame allows at that size without decoding more than it uses
const UNDERLAY_OVERSAMPLE = 1

// rec. 601 luma, as PIL's convert('L') (the python fit's input)
const LUMA_R = 0.299
const LUMA_G = 0.587
const LUMA_B = 0.114

// decode: the jpeg to a picture. prep: gray + downscale for the fit. underlay: the cut-out
export type AlignTimings = { decodeMs: number; prepMs: number; fitMs: number; underlayMs: number }

// the scale the fit starts from (core/align nominalScale), from the two files' focal lengths
export function visualScale(thermalJpeg: Uint8Array, visualJpeg: Uint8Array): number {
  const thermalFocal = readExif(thermalJpeg).focalLength35mm
  const visualFocal = readExif(visualJpeg).focalLength35mm
  if (!thermalFocal || !visualFocal) throw new Error('no 35 mm focal length in the exif')
  return nominalScale(thermalFocal, visualFocal)
}

function gray(raster: Raster, picture: Picture): Float32Array {
  const canvas = raster.createCanvas(picture.width, picture.height)
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(picture, 0, 0)
  const rgba = context.getImageData(0, 0, picture.width, picture.height).data
  const out = new Float32Array(picture.width * picture.height)
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    out[i] = LUMA_R * rgba[j] + LUMA_G * rgba[j + 1] + LUMA_B * rgba[j + 2]
  }
  return out
}

// visualJpeg: the full visual frame. scale0: from visualScale. returns the fit and the underlay:
// the footprint of the visual frame at underlayWidth x underlayHeight (2x thermal, 1280x1024, as
// the camera's own picture). parts of the footprint outside the visual frame are transparent.
// ms: where the time went
export async function alignVisual(
  raster: Raster,
  temps: Float32Array,
  thermalWidth: number,
  thermalHeight: number,
  visualJpeg: Uint8Array,
  scale0: number,
  underlayWidth: number,
  underlayHeight: number,
): Promise<{ fit: FitResult; underlay: OffscreenCanvas; ms: AlignTimings }> {
  const started = performance.now()
  const size = pictureSize(headerSegments(visualJpeg))
  const minScale = scale0 * (1 - FIT_SCALE_RANGE)
  const underlayVisualWidth = Math.ceil((UNDERLAY_OVERSAMPLE * underlayWidth) / minScale)
  const decodeWidth = Math.min(size.width, underlayVisualWidth)
  const decodeHeight = Math.round((decodeWidth * size.height) / size.width)
  const visual = await raster.decodeJpeg(visualJpeg, decodeWidth, decodeHeight)
  const decoded = performance.now()
  // the fit's downscale is core's lanczos, not the canvas's: skia's 'high' resize is softer, which
  // was enough to move dy a pixel off the python fit
  const fitWidth = fitVisualWidth(visual.width, thermalWidth, scale0)
  const fitHeight = Math.round((fitWidth * visual.height) / visual.width)
  const decodedImage = { width: visual.width, height: visual.height, data: gray(raster, visual) }
  const whole = { x: 0, y: 0, width: visual.width, height: visual.height }
  const pixels = resampleBox(decodedImage, whole, fitWidth, fitHeight)
  const prepared = performance.now()

  const fitImage = { width: fitWidth, height: fitHeight, data: pixels }
  const fit = fitVisual(temps, thermalWidth, thermalHeight, fitImage, scale0)
  const fitted = performance.now()

  const rect = footprintRect(visual.width, visual.height, fit, thermalWidth, thermalHeight)
  const underlay = raster.createCanvas(underlayWidth, underlayHeight)
  const context = underlay.getContext('2d')!
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  // a source rect past the picture's edges is clipped and the destination shrinks with it, so the
  // uncovered part stays transparent
  context.drawImage(visual, rect.x, rect.y, rect.width, rect.height, 0, 0, underlayWidth, underlayHeight)
  release(visual)
  const done = performance.now()

  const ms = {
    decodeMs: decoded - started,
    prepMs: prepared - decoded,
    fitMs: fitted - prepared,
    underlayMs: done - fitted,
  }
  return { fit, underlay, ms }
}
