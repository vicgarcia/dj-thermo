// one shot: the full set of tools from the old web viewer (modes, thresholds, underlay, masks with
// SAM, probes, export). the visual frame is optional; without it the underlay tools are hidden.
//
// this component loads the shot and handles navigation keys; ShotView holds the tools. a shot is
// shown whole or not at all: while its thermal image decodes and its visual aligns, a loading
// screen blocks the viewer (over the previous shot, if there was one). then the shot mounts hidden
// under it, and is shown once its stage has drawn. a failed alignment still opens the shot (the
// underlay panel says why); a failed decode shows the error instead.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Shot, ThermalFrame } from '@shared/types.ts'
import { currentShot, useStore } from '../state.tsx'
import { Header } from './Header.tsx'
import { LoadingScreen, type LoadStep } from './LoadingScreen.tsx'
import { loadFrame, loadUnderlay } from './session.ts'
import { ShotView } from './ShotView.tsx'
import './viewer.css'

// key: a shot and the visual it is shown with (the Image panel can load or swap the visual)
type Loaded = { key: string; shot: Shot; frame: ThermalFrame }

const keyOf = (shot: Shot) => `${shot.id}\n${shot.visual?.path ?? ''}`

// keys typed into these must not step through shots
const TEXT_ENTRY = 'input, select, textarea'

export function Viewer() {
  const { state, dispatch } = useStore()
  const shot = currentShot(state)
  // on screen and usable once nothing else is loading
  const [shown, setShown] = useState<Loaded | null>(null)
  // decoded and aligned, mounted hidden until its stage has drawn
  const [incoming, setIncoming] = useState<Loaded | null>(null)
  const [step, setStep] = useState<{ key: string; step: LoadStep } | null>(null)
  const [error, setError] = useState<{ key: string; message: string } | null>(null)
  const shownKey = useRef<string | null>(null)
  const incomingRef = useRef(incoming)
  incomingRef.current = incoming

  useEffect(() => {
    if (!shot) return
    const key = keyOf(shot)
    let cancelled = false
    setIncoming(null)
    setStep({ key, step: 'decode' })
    ;(async () => {
      const frame = await loadFrame(shot)
      if (cancelled) return
      if (shot.visual) {
        setStep({ key, step: 'align' })
        // a failed alignment still opens the shot: the underlay panel says why
        await loadUnderlay(shot, frame).catch(() => {})
        if (cancelled) return
      }
      setStep({ key, step: 'draw' })
      const loaded = { key, shot, frame }
      // the same images already on screen (a rescan, say) need no second mount
      if (shownKey.current === key) setShown(loaded)
      else setIncoming(loaded)
    })().catch((err: Error) => !cancelled && setError({ key, message: err.message }))
    return () => {
      cancelled = true
    }
  }, [shot])

  // the incoming shot has drawn: show it, unless another shot was opened meanwhile
  const reveal = useCallback((view: Loaded) => {
    if (incomingRef.current !== view) return
    shownKey.current = view.key
    setShown(view)
    setIncoming(null)
  }, [])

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
  const key = keyOf(shot)
  const failed = error?.key === key ? error.message : null
  if (failed) {
    return (
      <main className="viewer">
        <div className="viewer-body">
          <div className="viewer-main">
            <Header shot={shot} />
            <div className="viewer-status error">
              Can't read {shot.thermal.name}: {failed}
            </div>
          </div>
        </div>
      </main>
    )
  }

  const ready = shown?.key === key && !incoming
  // one keyed list, so the incoming shot keeps its instance (and its drawn canvases) when shown
  const views = [shown, incoming].filter((view): view is Loaded => view !== null)
  return (
    <main className="viewer" aria-busy={!ready}>
      {views.map((view) => {
        const hidden = view === incoming
        return (
          <div key={view.key} className={hidden ? 'viewer-view incoming' : 'viewer-view'} inert={!ready}>
            <ShotView
              shot={view.shot}
              frame={view.frame}
              header={<Header shot={view.shot} />}
              active={ready && !hidden}
              onShown={hidden ? () => reveal(view) : undefined}
            />
          </div>
        )
      })}
      {!ready && <LoadingScreen shot={shot} step={step?.key === key ? step.step : 'decode'} />}
    </main>
  )
}
