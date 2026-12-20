// SAM 2.1 (hiera-small) through onnxruntime-web, WebGPU first with a WASM fallback. holds the
// sessions and a small cache of image embeddings; see SamApi in shared/types for the semantics and
// sam/model.ts for the export's inputs, outputs and pre/post-processing.

import * as ort from 'onnxruntime-web/webgpu'
// the webgpu bundle embeds its js glue but loads this wasm (it serves the webgpu and wasm eps
// alike). importing it as a vite asset url makes it load from dev server and file:// the same way
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'
import type { SamBackend, SamBox, SamEmbedResult, SamMask, SamPoint } from '@shared/types.ts'
import {
  DECODER_DATA_FILE,
  DECODER_FILE,
  ENCODER_DATA_FILE,
  ENCODER_FILE,
  INPUT_SIZE,
  Lru,
  MASK_SIZE,
  MODEL_FILES,
  pickMask,
  toPixelValues,
  toPrompt,
  upsampleMask,
} from '../sam/model.ts'
import { expose, transfer } from './rpc.ts'

// embeddings are ~17 MB each (three feature maps), so keep only a few recent images
const CACHE_SIZE = 4
const DEFAULT_BACKENDS: SamBackend[] = ['webgpu', 'wasm']

ort.env.wasm.wasmPaths = { wasm: wasmUrl }
// single-threaded: wasm threads need SharedArrayBuffer (a cross-origin isolated page), and ort
// spawns its thread workers from its own module url, which vite folds into this worker's chunk.
// webgpu doesn't need threads; only the wasm fallback is slower for it
ort.env.wasm.numThreads = 1

type Embedding = {
  width: number
  height: number
  features: Record<string, ort.Tensor> // image_embeddings.0 / .1 / .2
}

type Sessions = { encoder: ort.InferenceSession; decoder: ort.InferenceSession; backend: SamBackend }

let sessions: Sessions | null = null
let loading: Promise<Sessions> | null = null
let loadError: string | null = null
// why webgpu was not used, when it was not (null: it worked, or nothing tried yet)
let webgpuError: string | null = null
const cache = new Lru<Embedding>(CACHE_SIZE)

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function createSessions(files: Record<string, Uint8Array>, backend: SamBackend): Promise<Sessions> {
  const options = (dataFile: string): ort.InferenceSession.SessionOptions => ({
    executionProviders: [backend],
    graphOptimizationLevel: 'all',
    externalData: [{ path: dataFile, data: files[dataFile] }],
  })
  const encoder = await ort.InferenceSession.create(files[ENCODER_FILE], options(ENCODER_DATA_FILE))
  try {
    const decoder = await ort.InferenceSession.create(files[DECODER_FILE], options(DECODER_DATA_FILE))
    return { encoder, decoder, backend }
  } catch (error) {
    await encoder.release()
    throw error
  }
}

// tries each backend in order. a webgpu session can be created and still fail on first run (e.g.
// shader limits), so a warm-up run of both models is part of its check; it also compiles the
// shaders, which otherwise add ~1 s to the first embed and to the first click
async function loadSessions(files: Record<string, Uint8Array>, backends: SamBackend[]): Promise<Sessions> {
  for (const name of MODEL_FILES) {
    if (!files[name]) throw new Error(`sam: missing model file ${name}`)
  }
  let lastError: unknown = new Error('sam: no backend requested')
  for (const backend of backends) {
    try {
      if (backend === 'wasm') return await createSessions(files, 'wasm')
      if (!('gpu' in navigator) || !navigator.gpu) throw new Error('navigator.gpu is not available')
      const webgpu = await createSessions(files, 'webgpu')
      try {
        await warmUp(webgpu)
        return webgpu
      } catch (error) {
        await Promise.all([webgpu.encoder.release(), webgpu.decoder.release()])
        throw error
      }
    } catch (error) {
      lastError = error
      if (backend === 'webgpu') {
        webgpuError = message(error)
        console.warn(`sam: webgpu failed: ${webgpuError}`)
      }
    }
  }
  throw lastError
}

async function runEncoder(encoder: ort.InferenceSession, pixels: Float32Array): Promise<Record<string, ort.Tensor>> {
  const pixelValues = new ort.Tensor('float32', pixels, [1, 3, INPUT_SIZE, INPUT_SIZE])
  try {
    return await encoder.run({ pixel_values: pixelValues })
  } finally {
    pixelValues.dispose()
  }
}

type Decoded = { scores: Float32Array; logits: Float32Array }

async function runDecoder(
  decoder: ort.InferenceSession,
  embedding: Embedding,
  points: SamPoint[],
  box: SamBox | undefined,
): Promise<Decoded> {
  const prompt = toPrompt(points, box, embedding.width, embedding.height)
  const inputs = {
    input_points: new ort.Tensor('float32', prompt.points, [1, 1, points.length, 2]),
    input_labels: new ort.Tensor('int64', prompt.labels, [1, 1, points.length]),
    input_boxes: new ort.Tensor('float32', prompt.box, [1, box ? 1 : 0, 4]),
  }
  const outputs = await decoder.run({ ...embedding.features, ...inputs })
  // data of cpu tensors outlives dispose(), which only frees gpu-side buffers
  const decoded = {
    scores: outputs.iou_scores.data as Float32Array,
    logits: outputs.pred_masks.data as Float32Array,
  }
  for (const tensor of Object.values(outputs)) tensor.dispose()
  return decoded
}

async function warmUp({ encoder, decoder }: Sessions): Promise<void> {
  const features = await runEncoder(encoder, new Float32Array(3 * INPUT_SIZE * INPUT_SIZE))
  const center = INPUT_SIZE / 2
  await runDecoder(decoder, { width: INPUT_SIZE, height: INPUT_SIZE, features }, [[center, center, 1]], undefined)
}

async function ready(): Promise<Sessions> {
  if (sessions) return sessions
  if (loading) return loading
  throw new Error(loadError ?? 'sam: model not loaded')
}

// sha-256 of the pixels and size: the same picture embedded twice reuses the cached embedding
async function contentId(rgba: Uint8ClampedArray, width: number, height: number): Promise<string> {
  const header = new Uint32Array([width, height])
  const bytes = new Uint8Array(header.byteLength + rgba.byteLength)
  bytes.set(new Uint8Array(header.buffer), 0)
  bytes.set(rgba, header.byteLength)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(digest.subarray(0, 12), (b) => b.toString(16).padStart(2, '0')).join('')
}

// one ort run at a time: two encoder runs in flight on the webgpu session hang forever, and the
// page can easily start a second (picking the tool embeds, then an early click embeds again)
let runQueue: Promise<unknown> = Promise.resolve()

function serial<T>(run: () => Promise<T>): Promise<T> {
  const next = runQueue.then(run, run)
  runQueue = next.catch(() => {})
  return next
}

const handlers = {
  // model files come from the page (window.thermo.readModel), since workers have no ipc. keyed by
  // file name (sam/model.ts MODEL_FILES). backends are tried in order (pass ['wasm'] to skip the
  // gpu). loading twice is a no-op
  async load(
    files: Record<string, Uint8Array>,
    backends: SamBackend[] = DEFAULT_BACKENDS,
  ): Promise<{ backend: SamBackend; webgpuError: string | null }> {
    if (!sessions) {
      loading ??= loadSessions(files, backends)
      try {
        sessions = await loading
        loadError = null
      } catch (error) {
        loadError = message(error)
        throw error
      } finally {
        loading = null
      }
    }
    return { backend: sessions.backend, webgpuError }
  },

  async status() {
    return { ready: sessions !== null, backend: sessions?.backend ?? null, error: loadError }
  },

  // the backend in use and why webgpu was skipped, if it was (not part of SamApi)
  async info() {
    return { backend: sessions?.backend ?? null, webgpuError, cached: cache.size }
  },

  async embed(image: ImageBitmap): Promise<SamEmbedResult> {
    const { encoder, backend } = await ready()
    const start = performance.now()
    const { width, height } = image
    const full = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!
    full.drawImage(image, 0, 0)
    const id = await contentId(full.getImageData(0, 0, width, height).data, width, height)
    if (!cache.get(id)) {
      // stretch to the square the encoder expects (no padding: sam 2 resizes without keeping aspect)
      const square = new OffscreenCanvas(INPUT_SIZE, INPUT_SIZE).getContext('2d', { willReadFrequently: true })!
      square.imageSmoothingQuality = 'high'
      square.drawImage(image, 0, 0, INPUT_SIZE, INPUT_SIZE)
      const pixels = toPixelValues(square.getImageData(0, 0, INPUT_SIZE, INPUT_SIZE).data)
      // a queued duplicate of this image finds it cached once its turn comes
      const outputs = await serial(async () => cache.get(id)?.features ?? runEncoder(encoder, pixels))
      cache.set(id, { width, height, features: outputs })
    }
    return { id, width, height, backend, ms: performance.now() - start }
  },

  async predict(id: string, points: SamPoint[], box?: SamBox): Promise<SamMask | null> {
    const { decoder } = await ready()
    const embedding = cache.get(id)
    if (!embedding) return null
    if (!points.length && !box) throw new Error('sam: predict needs a point or a box')
    const { width, height } = embedding
    const { scores, logits } = await serial(() => runDecoder(decoder, embedding, points, box))
    // the export always yields the multimask candidates; see pickMask for single-mask prompts
    const best = pickMask(scores)
    const mask = upsampleMask(logits, best * MASK_SIZE * MASK_SIZE, width, height)
    const result: SamMask = { mask, width, height, score: scores[best] }
    return transfer(result, [mask.buffer])
  },
}

export type SamWorker = typeof handlers
expose(handlers)
