// file names and the measurement params the temperatures were computed with

import type { Shot, ThermalFrame } from '@shared/types.ts'
import { fmt } from './format.ts'
import { Section } from './Section.tsx'

export function ImageSection({ shot, frame }: { shot: Shot; frame: ThermalFrame }) {
  const { emissivity, distanceM, humidityPct, reflectedTempC } = frame.params
  return (
    <Section title="Image">
      <dl className="files">
        <dt>R-JPEG</dt>
        <dd title={shot.thermal.path}>{shot.thermal.name}</dd>
        <dt>Visual</dt>
        <dd title={shot.visual?.path}>{shot.visual ? shot.visual.name : 'none'}</dd>
      </dl>
      <p className="hint params">
        {frame.width}×{frame.height} · ε {fmt(emissivity, 2)} · {fmt(distanceM, 1)} m · RH {fmt(humidityPct, 0)}% ·
        refl {fmt(reflectedTempC, 1)} °C
        {!shot.visual && ' · thermal only'}
      </p>
    </Section>
  )
}
