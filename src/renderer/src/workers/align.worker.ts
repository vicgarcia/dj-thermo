// aligns a visual frame to its thermal frame and cuts out the underlay, off the main thread. the
// work itself is pipeline/underlay, shared with the cli.

import type { FitResult } from '@shared/types.ts'
import { alignVisual, type AlignTimings } from '@pipeline/underlay.ts'
import { webRaster } from '../raster.ts'
import { expose, transfer } from './rpc.ts'

const handlers = {
  // see alignVisual. the underlay crosses to the page as a transferred bitmap
  async align(
    temps: Float32Array,
    thermalWidth: number,
    thermalHeight: number,
    visualJpeg: Uint8Array,
    nominalScale: number,
    underlayWidth: number,
    underlayHeight: number,
  ): Promise<{ fit: FitResult; underlay: ImageBitmap; ms: AlignTimings }> {
    const aligned = await alignVisual(
      webRaster,
      temps,
      thermalWidth,
      thermalHeight,
      visualJpeg,
      nominalScale,
      underlayWidth,
      underlayHeight,
    )
    const underlay = aligned.underlay.transferToImageBitmap()
    return transfer({ fit: aligned.fit, underlay, ms: aligned.ms }, [underlay])
  },
}

export type AlignWorker = typeof handlers
expose(handlers)
