// aligns a visual frame to its thermal frame and cuts out the underlay, off the main thread.
//
// owner: workstream B. stub until then: no visual underlay.

import type { FitResult } from '@shared/types.ts'
import { expose } from './rpc.ts'

const handlers = {
  // visualJpeg: the full visual frame. nominalScale: from core/align nominalScale on the two files'
  // focal lengths. returns the fit and the underlay: the footprint of the visual frame at
  // underlayWidth x underlayHeight (2x thermal, 1280x1024, as the camera's own picture)
  async align(
    _temps: Float32Array,
    _thermalWidth: number,
    _thermalHeight: number,
    _visualJpeg: Uint8Array,
    _nominalScale: number,
    _underlayWidth: number,
    _underlayHeight: number,
  ): Promise<{ fit: FitResult; underlay: ImageBitmap }> {
    throw new Error('align: not implemented (workstream B)')
  },
}

export type AlignWorker = typeof handlers
expose(handlers)
