// the aligned visual under the thermal render: on / off, thermal opacity, and how well it fit

import type { RenderSettings } from '@shared/types.ts'
import { Section } from './Section.tsx'
import type { UnderlayState } from './useUnderlay.ts'

const WEAK_FIT_SCORE = 0.15

type Props = {
  settings: RenderSettings
  state: UnderlayState
  onChange: (patch: Partial<RenderSettings>) => void
}

export function UnderlaySection({ settings, state, onChange }: Props) {
  const percent = Math.round(settings.thermalOpacity * 100)
  return (
    <Section title="Underlay">
      <label>
        Visual underlay
        <input
          type="checkbox"
          aria-label="Visual underlay"
          checked={settings.underlay}
          disabled={state.status !== 'ready'}
          onChange={(event) => onChange({ underlay: event.target.checked })}
        />
      </label>
      <label>
        Thermal opacity <span className="mono">{percent}%</span>
      </label>
      <input
        type="range"
        aria-label="Thermal opacity"
        min={0}
        max={100}
        step={1}
        value={percent}
        onChange={(event) => onChange({ thermalOpacity: Number(event.target.value) / 100 })}
      />
      <p className="hint">{fitText(state)}</p>
    </Section>
  )
}

function fitText(state: UnderlayState): string {
  if (state.status === 'pending') return 'Aligning the visual frame…'
  if (state.status === 'failed') return `Underlay unavailable: ${state.error}`
  if (state.status === 'none') return ''
  const { fit } = state.underlay
  return (
    `scale ${fit.scaleRatio.toFixed(3)}× nominal · shift (${fit.dx}, ${fit.dy}) px · ` +
    `edge score ${fit.score.toFixed(2)}${fit.score < WEAK_FIT_SCORE ? ' — weak match, check alignment' : ''}`
  )
}
