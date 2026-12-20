// draws a shot's thumbnail into a canvas: from the page cache when it is there, else through the
// shared queue. asks the decode worker without bytes first (it caches decoded frames by id), and
// reads the file only when the worker says it needs them.

import { useEffect, useRef, useState, type RefObject } from 'react'
import type { RenderSettings, Shot } from '@shared/types.ts'
import { transfer } from '../workers/rpc.ts'
import { decodeWorker } from '../workers/clients.ts'
import { createThumbQueue } from './thumbQueue.ts'

// the worker renders one at a time; a few in flight keep file reads overlapping with decodes
export const THUMB_CONCURRENCY = 4
// ~125 KB per 220 px thumbnail at 2x, so a few hundred stay cheap and make scrolling back instant
export const THUMB_CACHE_SIZE = 400

export const thumbQueue = createThumbQueue<ImageBitmap>({
  concurrency: THUMB_CONCURRENCY,
  cacheSize: THUMB_CACHE_SIZE,
  dispose: (bitmap) => bitmap.close(),
})

async function renderThumb(shot: Shot, settings: RenderSettings, width: number): Promise<ImageBitmap> {
  const cached = await decodeWorker.thumbnail(shot.id, settings, width)
  if (cached) return cached
  const bytes = await window.thermo.readFile(shot.thermal.path)
  // the bytes are not used again here, so hand them over instead of copying
  const jpeg = transfer(bytes, [bytes.buffer as ArrayBuffer])
  const bitmap = await decodeWorker.thumbnail(shot.id, settings, width, jpeg)
  if (!bitmap) throw new Error('the decoder returned no thumbnail')
  return bitmap
}

export type ThumbStatus = 'loading' | 'ready' | 'updating' | 'error'

export function useThumbnail(
  canvas: RefObject<HTMLCanvasElement | null>,
  shot: Shot,
  settings: RenderSettings,
  width: number,
  index: number,
): { status: ThumbStatus; error: string | null } {
  const [status, setStatus] = useState<ThumbStatus>('loading')
  const [error, setError] = useState<string | null>(null)
  // priority follows the cell's current position without re-requesting
  const indexRef = useRef(index)
  indexRef.current = index
  const settingsKey = JSON.stringify(settings)
  const key = `${shot.id}|${width}|${settingsKey}`
  // read in the effect; the key already captures every input that changes the picture
  const latest = useRef({ shot, settings })
  latest.current = { shot, settings }

  useEffect(() => {
    // keep showing the previous picture (other size or settings) until the new one lands
    setStatus((previous) => (previous === 'ready' || previous === 'updating' ? 'updating' : 'loading'))
    return thumbQueue.request(
      key,
      () => indexRef.current,
      () => renderThumb(latest.current.shot, latest.current.settings, width),
      (result) => {
        if (!result.ok) {
          setError(result.error)
          setStatus('error')
          return
        }
        const element = canvas.current
        if (!element) return
        element.width = result.value.width
        element.height = result.value.height
        element.getContext('2d')!.drawImage(result.value, 0, 0)
        setError(null)
        setStatus('ready')
      },
    )
  }, [key, width, canvas])

  return { status, error }
}
