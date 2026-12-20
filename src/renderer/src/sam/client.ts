// the page-side SamApi: loads the bundled model through window.thermo.readModel (workers have no
// ipc), hands it to sam.worker, and forwards embed / predict. the viewer imports `sam` from here.
//
// owner: workstream E. stub until then: never ready.

import type { SamApi } from '@shared/types.ts'

export const sam: SamApi = {
  status: async () => ({ ready: false, backend: null, error: 'Segment Anything is not built yet' }),
  embed: () => Promise.reject(new Error('Segment Anything is not built yet')),
  predict: () => Promise.reject(new Error('Segment Anything is not built yet')),
}
