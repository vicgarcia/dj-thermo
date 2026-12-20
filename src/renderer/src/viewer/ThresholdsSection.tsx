// the threshold band: histogram, the selection's range, lower / upper inputs and sliders. moving
// any of them fixes the band in °C; "full range" goes back to each image's own (auto) range

import type { Band, RenderSettings } from '@shared/types.ts'
import type { ResolvedBand, SelectionStats } from '@core/render.ts'
import { BandInput } from './BandInput.tsx'
import { fmt } from './format.ts'
import { Histogram } from './Histogram.tsx'
import { Section } from './Section.tsx'

const SLIDER_STEP_C = 0.05

type Props = {
  settings: RenderSettings
  stats: SelectionStats
  band: ResolvedBand
  onBand: (band: Band) => void
}

export function ThresholdsSection({ settings, stats, band, onBand }: Props) {
  // clamped to the selection's range and ordered, as the old setRange did
  function setRange(a: number, b: number) {
    const clamp = (value: number) => Math.max(stats.min, Math.min(stats.max, value))
    let lo = clamp(a)
    let hi = clamp(b)
    if (lo > hi) [lo, hi] = [hi, lo]
    onBand({ kind: 'fixed', lo, hi })
  }

  return (
    <Section title="Thresholds">
      <Histogram settings={settings} stats={stats} band={band} onDrag={setRange} />
      <div className="ends">
        <span data-testid="range-min">{fmt(stats.min)}</span>
        <span data-testid="range-max">{fmt(stats.max)}</span>
      </div>
      <BandInput label="Lower" value={band.lo} onCommit={(lo) => setRange(lo, band.hi)} />
      <input
        type="range"
        aria-label="Lower slider"
        min={stats.min}
        max={stats.max}
        step={SLIDER_STEP_C}
        value={band.lo}
        onChange={(event) => setRange(Number(event.target.value), band.hi)}
      />
      <BandInput label="Upper" value={band.hi} onCommit={(hi) => setRange(band.lo, hi)} />
      <input
        type="range"
        aria-label="Upper slider"
        min={stats.min}
        max={stats.max}
        step={SLIDER_STEP_C}
        value={band.hi}
        onChange={(event) => setRange(band.lo, Number(event.target.value))}
      />
      <div className="band-mode">
        <span className="hint">{settings.band.kind === 'auto' ? 'Full range (auto)' : band.empty ? 'Fixed band (no pixels in it)' : 'Fixed band'}</span>
        <button disabled={settings.band.kind === 'auto'} onClick={() => onBand({ kind: 'auto' })}>
          Reset to full range
        </button>
      </div>
    </Section>
  )
}
