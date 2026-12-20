// decodes R-JPEGs and renders grid thumbnails off the main thread.
//
// owner: workstream C (render). the decode itself comes from core/rjpeg (workstream A).

import type { RenderSettings, ThermalFrame } from '@shared/types.ts'
import { decodeThermal } from '@core/rjpeg.ts'
import { renderThermal } from '@core/render.ts'
import { expose, transfer } from './rpc.ts'

const handlers = {
  decode(jpeg: Uint8Array): ThermalFrame {
    const frame = decodeThermal(jpeg)
    return transfer(frame, [frame.temps.buffer as ArrayBuffer])
  },

  // the thermal render at `width` px wide (aspect kept). settings apply as in the viewer, with no
  // masks. stub: no caching, full-size render scaled down
  async thumbnail(jpeg: Uint8Array, settings: RenderSettings, width: number): Promise<ImageBitmap> {
    const frame = decodeThermal(jpeg)
    const rgba = renderThermal(frame, settings, null)
    const full = new OffscreenCanvas(frame.width, frame.height)
    full.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), frame.width, frame.height), 0, 0)
    const height = Math.round((width * frame.height) / frame.width)
    const bitmap = await createImageBitmap(full, { resizeWidth: width, resizeHeight: height, resizeQuality: 'medium' })
    return transfer(bitmap, [bitmap])
  },
}

export type DecodeWorker = typeof handlers
expose(handlers)
