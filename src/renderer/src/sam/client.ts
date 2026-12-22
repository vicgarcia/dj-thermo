// the page-side SamApi: loads the bundled model through window.thermo.readModel (workers have no
// ipc), hands it to sam.worker, and forwards embed / predict. the viewer imports `sam` from here.
//
// the model (~185 MB) loads once, through warmup(), which the app calls at startup so it loads in
// the background while the landing page shows. status() and samState() only report: not ready with
// no error while loading, ready once the sessions exist, or the load error. nothing retries a failed
// load; embed and predict wait for the one in flight.

import type { SamApi, SamBackend } from '@shared/types.ts'
import { samWorker } from '../workers/clients.ts'
import { transfer } from '../workers/rpc.ts'
import { MODEL_FILES } from './model.ts'

export type SamInfo = { backend: SamBackend | null; webgpuError: string | null }

let loading: Promise<SamInfo> | null = null
let info: SamInfo | null = null
let error: string | null = null

async function load(): Promise<SamInfo> {
  let bytes: Uint8Array[]
  try {
    bytes = await Promise.all(MODEL_FILES.map((name) => window.thermo.readModel(name)))
  } catch (reason) {
    const detail = reason instanceof Error ? reason.message : String(reason)
    throw new Error(`Segment Anything model files are missing (npm run fetch-model): ${detail}`)
  }
  const files = Object.fromEntries(MODEL_FILES.map((name, i) => [name, bytes[i]]))
  // transferred: the page has no other use for ~185 MB of model bytes
  return samWorker.load(transfer(files, bytes.map((b) => b.buffer as ArrayBuffer)))
}

// starts loading the model, once; resolves when it is ready
export function warmup(): Promise<SamInfo> {
  if (info) return Promise.resolve(info)
  if (error) return Promise.reject(new Error(error))
  loading ??= load().then(
    (result) => {
      info = result
      error = null
      if (result.webgpuError) console.warn(`sam: using ${result.backend}: ${result.webgpuError}`)
      return result
    },
    (reason: unknown) => {
      error = reason instanceof Error ? reason.message : String(reason)
      loading = null
      throw reason
    },
  )
  return loading
}

// the loaded model, waiting for the load in flight; never starts one
async function loaded(): Promise<SamInfo> {
  if (info) return info
  if (loading) return loading
  throw new Error(error ?? 'the auto-select model is not loaded')
}

export type SamState = { ready: boolean; backend: SamBackend | null; error: string | null }

// where the load stands, synchronously, so a viewer can render it without waiting a tick
export function samState(): SamState {
  return { ready: info !== null, backend: info?.backend ?? null, error }
}

// which backend runs the model, and why webgpu was skipped if it was. null until loaded
export function samInfo(): SamInfo | null {
  return info
}

export const sam: SamApi = {
  status: async () => samState(),
  embed: async (image) => {
    await loaded()
    return samWorker.embed(image)
  },
  predict: async (id, points, box) => {
    await loaded()
    return samWorker.predict(id, points, box)
  },
}
