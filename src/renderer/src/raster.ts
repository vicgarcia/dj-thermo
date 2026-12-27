// the pipeline's Raster on chromium's canvas, for the page and its workers

import type { Raster } from '@pipeline/raster.ts'

export const webRaster: Raster = {
  createCanvas: (width, height) => new OffscreenCanvas(width, height),
  // resized while decoding: an 8064x6048 frame decoded in full is ~195 MB of pixels
  decodeJpeg: (jpeg, width, height) =>
    createImageBitmap(new Blob([jpeg as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }), {
      resizeWidth: width,
      resizeHeight: height,
      resizeQuality: 'high',
    }),
  encodePng: async (canvas) =>
    new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()),
}
