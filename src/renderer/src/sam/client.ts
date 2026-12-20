// the page-side SamApi: loads the bundled model through window.thermo.readModel (workers have no
// ipc), hands it to sam.worker, and forwards embed / predict. the viewer imports `sam` from here.
//
// the model (~185 MB) loads on first use (status, embed or predict), or earlier through warmup().
// status() reports not ready with no error while loading, ready once the sessions exist, or the
// load error (a later embed / predict retries the load).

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

// starts loading the model if it isn't loaded or loading; resolves when it is ready. a failed load
// is retried on the next call
export function warmup(): Promise<SamInfo> {
  if (info) return Promise.resolve(info)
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

// which backend runs the model, and why webgpu was skipped if it was. null until loaded
export function samInfo(): SamInfo | null {
  return info
}

export const sam: SamApi = {
  // asking is a use: it starts the load, so a viewer polling status sees loading → ready
  status: async () => {
    if (!info && !loading && !error) warmup().catch(() => {})
    return { ready: info !== null, backend: info?.backend ?? null, error }
  },
  embed: async (image) => {
    await warmup()
    return samWorker.embed(image)
  },
  predict: async (id, points, box) => {
    await warmup()
    return samWorker.predict(id, points, box)
  },
}
