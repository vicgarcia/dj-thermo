// one shot: the full set of tools from the old web viewer (modes, thresholds, underlay, masks with
// SAM, probes, export). the visual frame is optional; without it the underlay tools are hidden.
//
// owner: workstream G. placeholder until then: decodes and renders with the current settings.

import { useEffect, useRef, useState } from 'react'
import { renderThermal } from '@core/render.ts'
import { currentShot, settingsFor, useStore } from '../state.tsx'
import { decodeWorker } from '../workers/clients.ts'

export function Viewer() {
  const { state, dispatch } = useStore()
  const shot = currentShot(state)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!shot) return
    let cancelled = false
    setError(null)
    window.thermo
      .readFile(shot.thermal.path)
      .then((bytes) => decodeWorker.decode(bytes))
      .then((frame) => {
        if (cancelled || !canvas.current) return
        const rgba = renderThermal(frame, settingsFor(state, shot.id), null)
        canvas.current.width = frame.width
        canvas.current.height = frame.height
        canvas.current.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), frame.width, frame.height), 0, 0)
      })
      .catch((err: Error) => !cancelled && setError(err.message))
    return () => {
      cancelled = true
    }
  }, [shot, state])

  if (!shot) return null
  return (
    <main className="viewer-placeholder">
      <header className="row">
        {state.scan && state.scan.shots.length > 1 && (
          <button onClick={() => dispatch({ type: 'show-grid' })}>Grid</button>
        )}
        <span>{shot.thermal.name}</span>
        <span className="hint">{shot.visual ? `+ ${shot.visual.name}` : 'thermal only'}</span>
      </header>
      {error ? <p className="error">{error}</p> : <canvas ref={canvas} />}
    </main>
  )
}
