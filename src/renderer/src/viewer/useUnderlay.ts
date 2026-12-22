// the aligned visual underlay for a shot, when it has a visual frame. alignment and exif come from
// other workstreams and may fail; the viewer then shows why and stays thermal only.
// the viewer waits for the alignment before it shows a shot, so this is normally settled from the
// first render; waiting here is the fallback for a shot shown before that

import { useEffect, useState } from 'react'
import type { Shot, ThermalFrame } from '@shared/types.ts'
import { loadUnderlay, type Underlay, underlayResult } from './session.ts'

export type UnderlayState =
  | { status: 'none' } // thermal-only shot
  | { status: 'pending' }
  | { status: 'ready'; underlay: Underlay }
  | { status: 'failed'; error: string }

// a result belongs to the visual it was computed for; the visual can be loaded or swapped while the
// shot stays open, and until the new one is aligned the state is pending
type Result = { visualPath: string; state: UnderlayState }

export function useUnderlay(shot: Shot, frame: ThermalFrame): UnderlayState {
  const [result, setResult] = useState<Result | null>(null)
  const visualPath = shot.visual?.path ?? null
  const settled = visualPath ? underlayResult(shot) : null

  useEffect(() => {
    if (!visualPath || settled) return
    let cancelled = false
    const settle = (state: UnderlayState) => !cancelled && setResult({ visualPath, state })
    loadUnderlay(shot, frame)
      .then((underlay) => settle({ status: 'ready', underlay }))
      .catch((err: Error) => settle({ status: 'failed', error: err.message }))
    return () => {
      cancelled = true
    }
  }, [shot, frame, visualPath, settled])

  if (!visualPath) return { status: 'none' }
  if (settled) return settled
  return result?.visualPath === visualPath ? result.state : { status: 'pending' }
}
