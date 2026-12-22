// segment anything for the auto tool of both panels. embeds the image picked to segment once per
// shot and source (the aligned visual, or a grayscale render of the temperatures), then predicts a
// mask per click or box. ports samEnsure / samPredict from the old masks.js

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SamBackend, SamBox, SamEmbedResult, SamPoint, ThermalFrame } from '@shared/types.ts'
import { sam, samInfo, type SamState, samState } from '../sam/client.ts'
import { resampleMask, thermalGrayRgba } from './masks.ts'

export type SamPrompt = { points: SamPoint[]; box: SamBox | null } // grid px

export type AutoSource = 'visual' | 'thermal'
type Embedding = { key: string; result: SamEmbedResult }

// embeddings by "<shot id>|<source>", for the session (sam's own cache may evict them: predict then
// returns null and the image is embedded again). promises, so a click during the encode waits for it
// instead of starting a second, concurrent encoder run
const embeddings = new Map<string, Promise<SamEmbedResult>>()

const STATUS_POLL_MS = 1000
const PROGRESS_TICK_MS = 500
// rough encoder times, so a slow cpu embed doesn't look stuck
const EMBED_ESTIMATE: Record<SamBackend, string> = { webgpu: 'under a second', wasm: 'about 12 s' }

function backendLabel(backend: SamBackend | null): string {
  return backend === 'webgpu' ? 'WebGPU' : backend === 'wasm' ? 'CPU (slow)' : 'unknown backend'
}
const EMPTY_PROMPT: SamPrompt = { points: [], box: null }

function stateText(state: SamState): string {
  if (state.ready) return `Ready · ${backendLabel(state.backend)}${samInfo()?.webgpuError ? ' (no WebGPU)' : ''}`
  if (state.error) return `Auto unavailable: ${state.error}`
  return 'Loading the auto-select model…'
}

export type SamControl = {
  ready: boolean // the model can run; false disables the tool
  status: string
  prompt: SamPrompt
  preview: Uint8Array | null // grid-sized
  addPoint(point: SamPoint): void
  setBox(box: SamBox): void
  clear(): void
}

type Input = {
  shotId: string
  frame: ThermalFrame
  visual: ImageBitmap | null // the aligned underlay, at grid size
  gridWidth: number
  gridHeight: number
  active: boolean // an auto tool is picked
  source: AutoSource // what to segment; thermal when there is no visual
}

async function sourceBitmap(input: Input, source: AutoSource): Promise<ImageBitmap> {
  // a copy: the sam client may transfer what it's given, and the underlay must stay drawable
  if (source === 'visual') return createImageBitmap(input.visual!)
  const { frame } = input
  const small = new OffscreenCanvas(frame.width, frame.height)
  small.getContext('2d')!.putImageData(new ImageData(thermalGrayRgba(frame.temps), frame.width, frame.height), 0, 0)
  const big = new OffscreenCanvas(input.gridWidth, input.gridHeight)
  big.getContext('2d')!.drawImage(small, 0, 0, input.gridWidth, input.gridHeight)
  return createImageBitmap(big)
}

export function useSam(input: Input): SamControl {
  // the model loads from app startup; it is often ready (or failed) before a shot opens, so start
  // from where it stands rather than a loading state that flips a tick later
  const [ready, setReady] = useState(() => samState().ready)
  const [status, setStatus] = useState(() => stateText(samState()))
  const [prompt, setPrompt] = useState<SamPrompt>(EMPTY_PROMPT)
  // the latest prompt, for building the next one outside a render
  const promptRef = useRef<SamPrompt>(EMPTY_PROMPT)
  const [preview, setPreview] = useState<Uint8Array | null>(null)
  const inputRef = useRef(input)
  inputRef.current = input
  const seq = useRef(0)
  const source: AutoSource = input.source === 'visual' && input.visual ? 'visual' : 'thermal'

  // poll until the model is ready or reports an error
  useEffect(() => {
    let cancelled = false
    let timer = 0
    async function poll() {
      const result = await sam.status().catch((err: Error) => ({ ready: false, backend: null, error: err.message }))
      if (cancelled) return
      setReady(result.ready)
      setStatus(stateText(result))
      if (!result.ready && !result.error) timer = window.setTimeout(poll, STATUS_POLL_MS)
    }
    poll()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [])

  const ensure = useCallback(
    async (fresh: boolean): Promise<Embedding | null> => {
      const current = inputRef.current
      const key = `${current.shotId}|${source}`
      const cached = embeddings.get(key)
      if (cached && !fresh) {
        try {
          return { key, result: await cached }
        } catch {
          return null // the encode that is already running reports its own error
        }
      }
      const backend = samInfo()?.backend ?? null
      const estimate = backend ? `, ${EMBED_ESTIMATE[backend]}` : ''
      const started = performance.now()
      const tick = () => {
        const seconds = ((performance.now() - started) / 1000).toFixed(1)
        setStatus(`Encoding the ${source} image… ${seconds} s (${backendLabel(backend)}${estimate})`)
      }
      tick()
      const timer = window.setInterval(tick, PROGRESS_TICK_MS)
      try {
        const pending = sourceBitmap(current, source).then((bitmap) => sam.embed(bitmap))
        embeddings.set(key, pending)
        pending.catch(() => embeddings.delete(key))
        const result = await pending
        setStatus(
          `Ready · segmenting the ${source} image (${backendLabel(result.backend)}, ` +
            `encoded in ${(result.ms / 1000).toFixed(1)} s)`,
        )
        return { key, result }
      } catch (err) {
        setStatus(`Auto unavailable: ${(err as Error).message}`)
        return null
      } finally {
        clearInterval(timer)
      }
    },
    [source],
  )

  // embed as soon as the tool is picked, so the first click is fast
  useEffect(() => {
    if (input.active && ready) void ensure(false)
  }, [input.active, ready, ensure])

  const predict = useCallback(
    async (next: SamPrompt) => {
      const mine = ++seq.current
      if (!next.points.length && !next.box) {
        setPreview(null)
        return
      }
      let embedding = await ensure(false)
      if (!embedding) return
      const { gridWidth, gridHeight } = inputRef.current
      const run = (result: SamEmbedResult) => {
        // prompts are in grid px; the embedded image may be another size
        const sx = result.width / gridWidth
        const sy = result.height / gridHeight
        const points = next.points.map(([x, y, label]): SamPoint => [x * sx, y * sy, label])
        const box = next.box
          ? ([next.box[0] * sx, next.box[1] * sy, next.box[2] * sx, next.box[3] * sy] as SamBox)
          : undefined
        return sam.predict(result.id, points, box)
      }
      setStatus('Segmenting…')
      try {
        let mask = await run(embedding.result)
        if (!mask) {
          // the embedding was evicted: encode again and retry once
          embedding = await ensure(true)
          if (!embedding) return
          mask = await run(embedding.result)
        }
        if (mine !== seq.current) return // a newer prompt is on its way
        if (!mask) {
          setStatus('Auto failed: the embedding was dropped twice')
          return
        }
        setPreview(resampleMask(mask.mask, mask.width, mask.height, gridWidth, gridHeight))
        setStatus(`Score ${mask.score.toFixed(2)} · Enter or Accept adds it to the selected item`)
      } catch (err) {
        if (mine === seq.current) setStatus(`Auto failed: ${(err as Error).message}`)
      }
    },
    [ensure],
  )

  const update = useCallback(
    (next: SamPrompt) => {
      promptRef.current = next
      setPrompt(next)
      void predict(next)
    },
    [predict],
  )

  const addPoint = useCallback(
    (point: SamPoint) => update({ ...promptRef.current, points: [...promptRef.current.points, point] }),
    [update],
  )

  const setBox = useCallback((box: SamBox) => update({ ...promptRef.current, box }), [update])

  const clear = useCallback(() => {
    seq.current++
    promptRef.current = EMPTY_PROMPT
    setPrompt(EMPTY_PROMPT)
    setPreview(null)
  }, [])

  // a prompt placed on one image means nothing on the other
  useEffect(() => clear(), [source, clear])

  return { ready, status, prompt, preview, addPoint, setBox, clear }
}
