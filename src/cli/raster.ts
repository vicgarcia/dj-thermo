// the pipeline's Raster on @napi-rs/canvas (skia, as in chromium), for plain node with no window.
// its canvas mirrors the browser's, so the casts to the DOM types hold for what the pipeline uses

import { type Canvas, createCanvas, loadImage } from '@napi-rs/canvas'
import type { Raster } from '@pipeline/raster.ts'

export const nodeRaster: Raster = {
  createCanvas: (width, height) => createCanvas(width, height) as unknown as OffscreenCanvas,
  async decodeJpeg(jpeg, width, height) {
    const image = await loadImage(jpeg)
    const canvas = createCanvas(width, height)
    const context = canvas.getContext('2d')
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, 0, 0, width, height)
    return canvas as unknown as OffscreenCanvas
  },
  encodePng: (canvas) => (canvas as unknown as Canvas).encode('png'),
}
