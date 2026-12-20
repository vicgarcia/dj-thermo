// SAM 2.1 (hiera-small) through onnxruntime-web, WebGPU first with a WASM fallback. holds the
// sessions and a small cache of image embeddings; see SamApi in shared/types for the semantics.
//
// owner: workstream E. stub until then: reports not ready.

import type { SamBox, SamEmbedResult, SamMask, SamPoint } from '@shared/types.ts'
import { expose } from './rpc.ts'

const handlers = {
  // model files come from the page (window.thermo.readModel), since workers have no ipc
  async load(_files: Record<string, Uint8Array>): Promise<void> {
    throw new Error('sam: not implemented (workstream E)')
  },
  async status() {
    return { ready: false, backend: null, error: 'not implemented (workstream E)' }
  },
  async embed(_image: ImageBitmap): Promise<SamEmbedResult> {
    throw new Error('sam: not implemented (workstream E)')
  },
  async predict(_id: string, _points: SamPoint[], _box?: SamBox): Promise<SamMask | null> {
    throw new Error('sam: not implemented (workstream E)')
  },
}

export type SamWorker = typeof handlers
expose(handlers)
