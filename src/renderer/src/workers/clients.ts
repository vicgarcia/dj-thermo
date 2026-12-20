// one shared instance of each worker for the whole page

import { wrap } from './rpc.ts'
import type { AlignWorker } from './align.worker.ts'
import type { DecodeWorker } from './decode.worker.ts'
import type { SamWorker } from './sam.worker.ts'

export const decodeWorker = wrap<DecodeWorker>(
  new Worker(new URL('./decode.worker.ts', import.meta.url), { type: 'module' }),
)
export const alignWorker = wrap<AlignWorker>(
  new Worker(new URL('./align.worker.ts', import.meta.url), { type: 'module' }),
)
export const samWorker = wrap<SamWorker>(new Worker(new URL('./sam.worker.ts', import.meta.url), { type: 'module' }))
