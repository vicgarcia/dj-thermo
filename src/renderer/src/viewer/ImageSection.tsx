// which files the shot is made of and the measurement params the temperatures were computed with.
// the visual frame is loaded here on demand: a thermal image opened on its own starts thermal only,
// and a folder's pairing can be overridden. hovering a name shows its full path

import { useState } from 'react'
import type { Shot, ThermalFrame } from '@shared/types.ts'
import { useStore } from '../state.tsx'
import { fmt } from './format.ts'
import { Section } from './Section.tsx'

export function ImageSection({ shot, frame }: { shot: Shot; frame: ThermalFrame }) {
  const { dispatch } = useStore()
  const [error, setError] = useState<string | null>(null)
  const { emissivity, distanceM, humidityPct, reflectedTempC } = frame.params

  async function loadVisual() {
    setError(null)
    try {
      const visual = await window.thermo.openVisual(shot.thermal.path)
      if (visual) dispatch({ type: 'set-visual', id: shot.id, visual })
    } catch (err) {
      setError((err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    }
  }

  return (
    <Section title="Image">
      <dl className="files">
        <dt>Thermal</dt>
        <dd title={shot.thermal.path}>{shot.thermal.name}</dd>
        <dt>Visual</dt>
        <dd>
          {/* the name itself opens the file dialog: "Load image" until one is picked, then the
              file's name, which picks a different one */}
          <button
            className={shot.visual ? 'link' : 'link placeholder'}
            title={shot.visual ? `${shot.visual.path}\nClick to choose a different visual image` : undefined}
            onClick={loadVisual}
          >
            {shot.visual ? shot.visual.name : 'Load image'}
          </button>
        </dd>
      </dl>
      {error && <p className="error">{error}</p>}
      <p className="hint params">
        {frame.width}×{frame.height} · ε {fmt(emissivity, 2)} · {fmt(distanceM, 1)} m · RH {fmt(humidityPct, 0)}% ·
        refl {fmt(reflectedTempC, 1)} °C
        {!shot.visual && ' · thermal only'}
      </p>
    </Section>
  )
}
