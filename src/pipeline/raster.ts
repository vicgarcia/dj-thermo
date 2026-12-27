// the few things the pipeline needs from a platform's canvas, so the app (chromium, in
// renderer/src/raster.ts) and the cli (node, in cli/raster.ts) run the same code. typed as the
// browser's canvas, which the cli's library mirrors.

// anything the pipeline can draw: a decoded photo, or a canvas it made
export type Picture = ImageBitmap | OffscreenCanvas

export type Raster = {
  createCanvas(width: number, height: number): OffscreenCanvas
  // the picture scaled to width x height, filtered properly when shrinking
  decodeJpeg(jpeg: Uint8Array, width: number, height: number): Promise<Picture>
  encodePng(canvas: OffscreenCanvas): Promise<Uint8Array>
}

// frees a bitmap's pixels now rather than at the next garbage collection; a canvas has no such call
export function release(picture: Picture | null): void {
  if (picture && 'close' in picture) picture.close()
}
