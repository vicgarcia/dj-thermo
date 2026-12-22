// compact RenderSettings editor for many shots at once. edits a draft; "apply" copies it onto the
// selection (or every shown shot when nothing is selected). the draft follows the focused shot's
// settings (or the defaults) until it is edited, so it always starts from something on screen.
// export (of the selection, or every shot) sits at the bottom of the panel.

import { useEffect, useState } from 'react'
import type { Band, OutsideStyle, PaletteName, RenderMode, RenderSettings } from '@shared/types.ts'
import { OUTSIDE_LABELS, PALETTE_LABELS, PALETTES } from '@core/render.ts'
import { shortcut } from '../platform.ts'

const MODE_LABELS: Record<RenderMode, string> = { abs: 'Absolute', eq: 'Equalized', iso: 'Isotherms' }
// a fixed band starts here until the user types one (typical roof and facade temperatures)
const DEFAULT_FIXED_BAND = { lo: 10, hi: 40 }
const MIN_STEP_C = 0.05
// stops sampled from a palette for its css preview
const SWATCH_STOPS = 9

function swatch(palette: PaletteName): string {
  const lut = PALETTES[palette]
  const stops = Array.from({ length: SWATCH_STOPS }, (_, i) => {
    const [r, g, b] = lut[Math.round((i / (SWATCH_STOPS - 1)) * 255)]
    return `rgb(${r},${g},${b})`
  })
  return `linear-gradient(90deg, ${stops.join(', ')})`
}

type Props = {
  source: RenderSettings // the focused shot's settings, or the defaults
  sourceLabel: string
  targetCount: number
  targetLabel: string // "3 selected" or "all 120"
  exportLabel: string // "3 selected" or "all"
  onApply: (settings: RenderSettings) => void
  onExport: () => void
}

export function BatchPanel({ source, sourceLabel, targetCount, targetLabel, exportLabel, onApply, onExport }: Props) {
  const [draft, setDraft] = useState(source)
  const [dirty, setDirty] = useState(false)
  const [applied, setApplied] = useState(false)

  useEffect(() => {
    if (!dirty) setDraft(source)
  }, [source, dirty])

  function edit(patch: Partial<RenderSettings>) {
    setDraft((current) => ({ ...current, ...patch }))
    setDirty(true)
    setApplied(false)
  }

  function setBand(band: Band) {
    edit({ band })
  }

  function apply() {
    onApply(draft)
    setDirty(false)
    setApplied(true)
  }

  const band = draft.band
  return (
    <aside className="batch side">
      <section className="panel" data-section="Batch settings">
        <header className="batch-head">
          <h2>Batch settings</h2>
          <span className="batch-source" title="the panel starts from these settings">
            {dirty ? 'edited' : `from ${sourceLabel}`}
          </span>
        </header>

        <div className="field">
          <span>Mode</span>
          <div className="seg" role="radiogroup" aria-label="Mode">
            {(Object.keys(MODE_LABELS) as RenderMode[]).map((mode) => (
              <button
                key={mode}
                role="radio"
                aria-checked={draft.mode === mode}
                className={draft.mode === mode ? 'on' : ''}
                onClick={() => edit({ mode })}
              >
                {MODE_LABELS[mode]}
              </button>
            ))}
          </div>
        </div>

        {draft.mode === 'iso' && (
          <label className="field inline">
            <span>Isotherm step</span>
            <span className="unit-input">
              <input
                type="number"
                min={MIN_STEP_C}
                step={0.5}
                value={draft.stepC}
                onChange={(event) => edit({ stepC: Math.max(MIN_STEP_C, Number(event.target.value) || 1) })}
              />
              °C
            </span>
          </label>
        )}

        <label className="field">
          <span>Palette</span>
          <select
            aria-label="Palette"
            value={draft.palette}
            onChange={(event) => edit({ palette: event.target.value as PaletteName })}
          >
            {(Object.keys(PALETTE_LABELS) as PaletteName[]).map((name) => (
              <option key={name} value={name}>
                {PALETTE_LABELS[name]}
              </option>
            ))}
          </select>
          <div className="swatch-bar" style={{ background: swatch(draft.palette) }} />
        </label>

        <div className="field">
          <span>Band</span>
          <div className="seg" role="radiogroup" aria-label="Band">
            <button
              role="radio"
              aria-checked={band.kind === 'auto'}
              className={band.kind === 'auto' ? 'on' : ''}
              onClick={() => setBand({ kind: 'auto' })}
            >
              Auto per image
            </button>
            <button
              role="radio"
              aria-checked={band.kind === 'fixed'}
              className={band.kind === 'fixed' ? 'on' : ''}
              onClick={() => band.kind !== 'fixed' && setBand({ kind: 'fixed', ...DEFAULT_FIXED_BAND })}
            >
              Fixed
            </button>
          </div>
          {band.kind === 'fixed' && (
            <div className="band-inputs">
              <label className="unit-input">
                <input
                  type="number"
                  aria-label="Band low"
                  step={0.5}
                  value={band.lo}
                  onChange={(event) => setBand({ ...band, lo: Number(event.target.value) })}
                />
                °C
              </label>
              <span className="hint">to</span>
              <label className="unit-input">
                <input
                  type="number"
                  aria-label="Band high"
                  step={0.5}
                  value={band.hi}
                  onChange={(event) => setBand({ ...band, hi: Number(event.target.value) })}
                />
                °C
              </label>
            </div>
          )}
          <p className="hint">
            {band.kind === 'fixed'
              ? 'The same band on every shot makes them comparable.'
              : 'Each shot uses its own full range.'}
          </p>
        </div>

        <label className="field">
          <span>Out of band</span>
          <select
            aria-label="Out of band"
            value={draft.outside}
            onChange={(event) => edit({ outside: event.target.value as OutsideStyle })}
          >
            {(Object.keys(OUTSIDE_LABELS) as OutsideStyle[]).map((style) => (
              <option key={style} value={style}>
                {OUTSIDE_LABELS[style]}
              </option>
            ))}
          </select>
        </label>

        <label className="check">
          <input type="checkbox" checked={draft.legend} onChange={(event) => edit({ legend: event.target.checked })} />
          Legend in exports
        </label>

        <label className="check">
          <input
            type="checkbox"
            checked={draft.underlay}
            onChange={(event) => edit({ underlay: event.target.checked })}
          />
          Visual underlay (shots with T+V)
        </label>
        {draft.underlay && (
          <label className="field inline">
            <span>Thermal opacity</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(draft.thermalOpacity * 100)}
              onChange={(event) => edit({ thermalOpacity: Number(event.target.value) / 100 })}
            />
            <span className="mono">{Math.round(draft.thermalOpacity * 100)}%</span>
          </label>
        )}

        <div className="batch-actions">
          <button className="accent" disabled={!targetCount} onClick={apply}>
            Apply to {targetLabel}
          </button>
          {dirty && (
            <button
              className="ghost"
              onClick={() => {
                setDirty(false)
                setDraft(source)
              }}
            >
              Reset
            </button>
          )}
        </div>
        {applied && <p className="hint applied">Applied. Thumbnails update as they render.</p>}
        <p className="hint">Thumbnails show the thermal render only; underlay and legend go into exports.</p>
      </section>

      <section className="panel batch-export" data-section="Export">
        <h2>Export</h2>
        <button className="accent" onClick={onExport} disabled={!targetCount} title={`Export (${shortcut('mod+e')})`}>
          Export {exportLabel}…
        </button>
      </section>
    </aside>
  )
}
