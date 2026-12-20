// decodes R-JPEGs and renders grid thumbnails off the main thread.
//
// owner: workstream C (render). the decode itself comes from core/rjpeg (workstream A).

import type { RenderSettings, ThermalFrame } from '@shared/types.ts'
import { decodeThermal } from '@core/rjpeg.ts'
import { renderThermalInto, type SelectionStats, selectionStats } from '@core/render.ts'
import { expose, transfer } from './rpc.ts'

// decoded frames kept for thumbnails: ~1.3 MB of temps each, so 48 is ~63 MB (plus ~1.3 MB more
// for each frame that has been rendered in 'eq' mode, which needs the sorted temps)
const CACHE_FRAMES = 48

type Cached = { frame: ThermalFrame; sorted: SelectionStats | null }

// least recently used first (a Map iterates in insertion order; a hit re-inserts the entry)
const cache = new Map<string, Cached>()

function cacheGet(id: string): Cached | undefined {
  const entry = cache.get(id)
  if (entry) {
    cache.delete(id)
    cache.set(id, entry)
  }
  return entry
}

function cachePut(id: string, frame: ThermalFrame): Cached {
  cache.delete(id)
  const entry: Cached = { frame, sorted: null }
  cache.set(id, entry)
  while (cache.size > CACHE_FRAMES) cache.delete(cache.keys().next().value!)
  return entry
}

const NO_TEMPS = new Float32Array(0)

// only 'eq' reads the sorted temps; the other modes need just the range, so skip the sort
function statsFor(entry: Cached, settings: RenderSettings): SelectionStats {
  if (settings.mode === 'eq') return (entry.sorted ??= selectionStats(entry.frame, null))
  if (entry.sorted) return entry.sorted
  const { minC, maxC } = entry.frame
  // what selectionStats would report: the float32 extremes
  return { sorted: NO_TEMPS, min: Math.fround(minC), max: Math.fround(maxC) }
}

// one full-size render target, reused across thumbnails (a worker renders one at a time)
let rgba: Uint8ClampedArray<ArrayBuffer> | null = null
let canvas: OffscreenCanvas | null = null

const handlers = {
  decode(jpeg: Uint8Array): ThermalFrame {
    const frame = decodeThermal(jpeg)
    return transfer(frame, [frame.temps.buffer as ArrayBuffer])
  },

  // the thermal render of shot `id` at `width` px wide (aspect kept), with these settings and no
  // masks. decoded frames are cached by id (LRU, CACHE_FRAMES), so re-rendering after a settings
  // change needs no bytes: call without jpeg first; null means the frame is not cached, so read the
  // file and call again with it. passing jpeg always decodes it and replaces the cached frame
  async thumbnail(
    id: string,
    settings: RenderSettings,
    width: number,
    jpeg?: Uint8Array,
  ): Promise<ImageBitmap | null> {
    const entry = jpeg ? cachePut(id, decodeThermal(jpeg)) : cacheGet(id)
    if (!entry) return null
    const { frame } = entry
    const size = frame.width * frame.height * 4
    if (!rgba || rgba.length !== size) rgba = new Uint8ClampedArray(size)
    renderThermalInto(rgba, frame, settings, null, statsFor(entry, settings))
    if (!canvas || canvas.width !== frame.width || canvas.height !== frame.height) {
      canvas = new OffscreenCanvas(frame.width, frame.height)
    }
    canvas.getContext('2d')!.putImageData(new ImageData(rgba, frame.width, frame.height), 0, 0)
    const resizeWidth = Math.max(1, Math.round(width))
    const resizeHeight = Math.max(1, Math.round((resizeWidth * frame.height) / frame.width))
    // 'high' filters properly when shrinking, so isotherm edges and hot spots don't alias
    const bitmap = await createImageBitmap(canvas, { resizeWidth, resizeHeight, resizeQuality: 'high' })
    return transfer(bitmap, [bitmap])
  },
}

export type DecodeWorker = typeof handlers
expose(handlers)
