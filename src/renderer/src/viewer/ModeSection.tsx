// absolute / equalized / isotherm mapping, with what each one shows and the isotherm step

import { useEffect, useState } from 'react'
import type { RenderMode, RenderSettings } from '@shared/types.ts'
import { MIN_STEP_C } from '@core/render.ts'
import { Section } from './Section.tsx'

const MODE_LABELS: Record<RenderMode, string> = { abs: 'Absolute', eq: 'Equalized', iso: 'Isotherms' }

const MODE_INFO: Record<RenderMode, string> = {
  abs: 'Colors map linearly to temperature across the band. Best for reading actual values.',
  eq:
    'Histogram equalization: each color covers an equal share of in-band pixels, revealing subtle ' +
    'gradients where temperatures cluster. Colors are no longer linear in °C.',
  iso:
    'Splits the band into fixed temperature steps, so areas at the same temperature share one ' +
    'color and boundaries read like contour lines.',
}

type Props = {
  settings: RenderSettings
  onMode: (mode: RenderMode) => void
  onStep: (stepC: number) => void
}

export function ModeSection({ settings, onMode, onStep }: Props) {
  // typed text is kept until committed, so a half-typed "0." isn't rewritten
  const [step, setStep] = useState(String(settings.stepC))
  useEffect(() => setStep(String(settings.stepC)), [settings.stepC])

  function commitStep() {
    const value = Math.max(MIN_STEP_C, Number(step) || 1)
    setStep(String(value))
    if (value !== settings.stepC) onStep(value)
  }

  return (
    <Section title="Mode">
      <select
        className="wide"
        aria-label="Mode"
        value={settings.mode}
        onChange={(event) => onMode(event.target.value as RenderMode)}
      >
        {(Object.keys(MODE_LABELS) as RenderMode[]).map((mode) => (
          <option key={mode} value={mode}>
            {MODE_LABELS[mode]}
          </option>
        ))}
      </select>
      <p className="info">{MODE_INFO[settings.mode]}</p>
      {settings.mode === 'iso' && (
        <label>
          Band step (°C)
          <input
            type="number"
            min={MIN_STEP_C}
            step={0.1}
            value={step}
            onChange={(event) => setStep(event.target.value)}
            onBlur={commitStep}
            onKeyDown={(event) => event.key === 'Enter' && commitStep()}
          />
        </label>
      )}
    </Section>
  )
}
