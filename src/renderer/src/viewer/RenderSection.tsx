// palette, out-of-band style and the legend toggle. "transparent" needs an underlay to show, so
// it's offered only when one is available

import type { OutsideStyle, PaletteName, RenderSettings } from '@shared/types.ts'
import { OUTSIDE_LABELS, PALETTE_LABELS } from '@core/render.ts'
import { Section } from './Section.tsx'

type Props = {
  settings: RenderSettings
  canClear: boolean
  onChange: (patch: Partial<RenderSettings>) => void
}

export function RenderSection({ settings, canClear, onChange }: Props) {
  const outsides = (Object.keys(OUTSIDE_LABELS) as OutsideStyle[]).filter((style) => canClear || style !== 'clear')
  const outside = !canClear && settings.outside === 'clear' ? 'gray' : settings.outside
  return (
    <Section title="Render">
      <label>
        In-band palette
        <select
          aria-label="Palette"
          value={settings.palette}
          onChange={(event) => onChange({ palette: event.target.value as PaletteName })}
        >
          {(Object.keys(PALETTE_LABELS) as PaletteName[]).map((name) => (
            <option key={name} value={name}>
              {PALETTE_LABELS[name]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Out of band
        <select
          aria-label="Out of band"
          value={outside}
          onChange={(event) => onChange({ outside: event.target.value as OutsideStyle })}
        >
          {outsides.map((style) => (
            <option key={style} value={style}>
              {OUTSIDE_LABELS[style]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Legend
        <input
          type="checkbox"
          aria-label="Legend"
          checked={settings.legend}
          onChange={(event) => onChange({ legend: event.target.checked })}
        />
      </label>
    </Section>
  )
}
