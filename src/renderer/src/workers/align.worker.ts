// aligns a visual frame to its thermal frame and cuts out the underlay, off the main thread.
// one jpeg decode, straight to the size the underlay needs (an 8064x6048 frame decoded in full is
// ~195 MB of pixels); the fit runs on a further downscale of that (core/align fitVisualWidth).

import type { FitResult } from '@shared/types.ts'
import { FIT_SCALE_RANGE, fitVisual, fitVisualWidth, footprintRect, resampleBox } from '@core/align.ts'
import { pictureSize } from '@core/exif.ts'
import { headerSegments } from '@core/jpeg.ts'
import { expose, transfer } from './rpc.ts'

// visual px per underlay px at the smallest searched scale; 1 keeps the underlay as sharp as the
// visual frame allows at that size without decoding more than it uses
const UNDERLAY_OVERSAMPLE = 1

// rec. 601 luma, as PIL's convert('L') (the python fit's input)
const LUMA_R = 0.299
const LUMA_G = 0.587
const LUMA_B = 0.114

// decode: the jpeg to a bitmap. prep: gray + downscale for the fit. underlay: the cut-out bitmap
export type AlignTimings = { decodeMs: number; prepMs: number; fitMs: number; underlayMs: number }

function gray(bitmap: ImageBitmap): Float32Array {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bitmap, 0, 0)
  const rgba = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data
  const out = new Float32Array(bitmap.width * bitmap.height)
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    out[i] = LUMA_R * rgba[j] + LUMA_G * rgba[j + 1] + LUMA_B * rgba[j + 2]
  }
  return out
}

const handlers = {
  // visualJpeg: the full visual frame. nominalScale: from core/align nominalScale on the two files'
  // focal lengths. returns the fit and the underlay: the footprint of the visual frame at
  // underlayWidth x underlayHeight (2x thermal, 1280x1024, as the camera's own picture). parts of
  // the footprint outside the visual frame are transparent. ms: where the time went
  async align(
    temps: Float32Array,
    thermalWidth: number,
    thermalHeight: number,
    visualJpeg: Uint8Array,
    nominalScale: number,
    underlayWidth: number,
    underlayHeight: number,
  ): Promise<{ fit: FitResult; underlay: ImageBitmap; ms: AlignTimings }> {
    const started = performance.now()
    const size = pictureSize(headerSegments(visualJpeg))
    const minScale = nominalScale * (1 - FIT_SCALE_RANGE)
    const underlayVisualWidth = Math.ceil((UNDERLAY_OVERSAMPLE * underlayWidth) / minScale)
    const decodeWidth = Math.min(size.width, underlayVisualWidth)
    const decodeHeight = Math.round((decodeWidth * size.height) / size.width)
    const blob = new Blob([visualJpeg as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' })
    const visual = await createImageBitmap(blob, {
      resizeWidth: decodeWidth,
      resizeHeight: decodeHeight,
      resizeQuality: 'high',
    })
    const decoded = performance.now()
    // the fit's downscale is core's lanczos, not the canvas's: skia's 'high' resize is softer, which
    // was enough to move dy a pixel off the python fit
    const fitWidth = fitVisualWidth(visual.width, thermalWidth, nominalScale)
    const fitHeight = Math.round((fitWidth * visual.height) / visual.width)
    const decodedImage = { width: visual.width, height: visual.height, data: gray(visual) }
    const whole = { x: 0, y: 0, width: visual.width, height: visual.height }
    const pixels = resampleBox(decodedImage, whole, fitWidth, fitHeight)
    const prepared = performance.now()

    const fitImage = { width: fitWidth, height: fitHeight, data: pixels }
    const fit = fitVisual(temps, thermalWidth, thermalHeight, fitImage, nominalScale)
    const fitted = performance.now()

    const rect = footprintRect(visual.width, visual.height, fit, thermalWidth, thermalHeight)
    const canvas = new OffscreenCanvas(underlayWidth, underlayHeight)
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    // a source rect past the bitmap's edges is clipped and the destination shrinks with it, so
    // the uncovered part stays transparent
    ctx.drawImage(visual, rect.x, rect.y, rect.width, rect.height, 0, 0, underlayWidth, underlayHeight)
    visual.close()
    const underlay = canvas.transferToImageBitmap()
    const done = performance.now()

    const ms = {
      decodeMs: decoded - started,
      prepMs: prepared - decoded,
      fitMs: fitted - prepared,
      underlayMs: done - fitted,
    }
    return transfer({ fit, underlay, ms }, [underlay])
  },
}

export type AlignWorker = typeof handlers
expose(handlers)
