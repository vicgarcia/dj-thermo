// the aligned visual underlay for a shot, when it has a visual frame. alignment and exif come from
// other workstreams and may fail; the viewer then shows why and stays thermal only

import { useEffect, useState } from 'react'
import type { Shot, ThermalFrame } from '@shared/types.ts'
import { loadUnderlay, type Underlay } from './session.ts'

export type UnderlayState =
  | { status: 'none' } // thermal-only shot
  | { status: 'pending' }
  | { status: 'ready'; underlay: Underlay }
  | { status: 'failed'; error: string }

export function useUnderlay(shot: Shot, frame: ThermalFrame): UnderlayState {
  const [state, setState] = useState<UnderlayState>(shot.visual ? { status: 'pending' } : { status: 'none' })

  useEffect(() => {
    if (!shot.visual) return
    let cancelled = false
    loadUnderlay(shot, frame)
      .then((underlay) => !cancelled && setState({ status: 'ready', underlay }))
      .catch((err: Error) => !cancelled && setState({ status: 'failed', error: err.message }))
    return () => {
      cancelled = true
    }
  }, [shot, frame])

  return state
}
