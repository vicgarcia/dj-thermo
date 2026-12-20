// one shot: the full set of tools from the old web viewer (modes, thresholds, underlay, masks with
// SAM, probes, export). the visual frame is optional; without it the underlay tools are hidden.
//
// this component loads the frame and handles navigation keys; ShotView holds the tools. the
// previous shot stays on screen until the next one has decoded, so stepping doesn't flash.

import { useEffect, useState } from 'react'
import type { Shot, ThermalFrame } from '@shared/types.ts'
import { currentShot, useStore } from '../state.tsx'
import { Header } from './Header.tsx'
import { loadFrame } from './session.ts'
import { ShotView } from './ShotView.tsx'
import './viewer.css'

type Loaded = { shot: Shot; frame: ThermalFrame }

// keys typed into these must not step through shots
const TEXT_ENTRY = 'input, select, textarea'

export function Viewer() {
  const { state, dispatch } = useStore()
  const shot = currentShot(state)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<{ id: string; message: string } | null>(null)

  useEffect(() => {
    if (!shot) return
    let cancelled = false
    loadFrame(shot)
      .then((frame) => !cancelled && setLoaded({ shot, frame }))
      .catch((err: Error) => !cancelled && setError({ id: shot.id, message: err.message }))
    return () => {
      cancelled = true
    }
  }, [shot])

  // bubble phase: the stage's tools listen in the capture phase and claim Esc / Enter first
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.target instanceof Element && event.target.matches(TEXT_ENTRY)) return
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault()
        dispatch({ type: 'step', delta: event.key === 'ArrowRight' ? 1 : -1 })
      } else if (event.key === 'Escape') {
        dispatch({ type: 'show-grid' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dispatch])

  if (!shot) return null
  const failed = error?.id === shot.id ? error.message : null
  return (
    <main className="viewer">
      {!failed && loaded ? (
        <ShotView key={loaded.shot.id} shot={loaded.shot} frame={loaded.frame} header={<Header shot={shot} />} />
      ) : (
        <div className="viewer-body">
          <div className="viewer-main">
            <Header shot={shot} />
            {failed ? (
              <div className="viewer-status error">Can't read {shot.thermal.name}: {failed}</div>
            ) : (
              <div className="viewer-status hint">Decoding {shot.thermal.name}…</div>
            )}
          </div>
        </div>
      )}
    </main>
  )
}
