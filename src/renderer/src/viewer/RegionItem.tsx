// one row of the masks or probes list: color, editable label, apply (masks), show, delete, and its
// readings. rows that take shapes (masks, area probes) are selected by clicking them

import type { ReactNode } from 'react'
import { fmt } from './format.ts'
import type { MaskStats } from './masks.ts'

type Props = {
  kind: 'mask' | 'probe'
  id: string
  label: string
  color?: string
  active?: boolean
  visible: boolean
  apply?: boolean // masks only
  children: ReactNode // readings
  onSelect?: () => void
  onLabel: (label: string) => void
  onApply?: (apply: boolean) => void
  onVisible: (visible: boolean) => void
  onDelete: () => void
}

export function RegionItem(props: Props) {
  // clicks on the controls shouldn't also select the row
  const stop = (event: React.SyntheticEvent) => event.stopPropagation()
  const className = [props.onSelect ? 'selectable' : '', props.active ? 'active' : ''].join(' ').trim()
  const dataId = props.kind === 'mask' ? { 'data-mask': props.id } : { 'data-probe': props.id }
  return (
    <li className={className || undefined} {...dataId} onClick={props.onSelect}>
      <div className="head">
        {props.color && <span className="swatch" style={{ background: props.color }} />}
        <input
          type="text"
          aria-label={`Label for ${props.id}`}
          spellCheck={false}
          value={props.label}
          onClick={stop}
          onChange={(event) => props.onLabel(event.target.value)}
        />
        {props.onApply && (
          <label onClick={stop}>
            <input
              type="checkbox"
              checked={props.apply}
              onChange={(event) => props.onApply?.(event.target.checked)}
            />{' '}
            apply
          </label>
        )}
        <label onClick={stop}>
          <input type="checkbox" checked={props.visible} onChange={(event) => props.onVisible(event.target.checked)} />{' '}
          show
        </label>
        <button
          title="Delete"
          onClick={(event) => {
            stop(event)
            props.onDelete()
          }}
        >
          ×
        </button>
      </div>
      {props.children}
    </li>
  )
}

// the readings of a mask or area probe
export function StatsReadings({ stats }: { stats: MaskStats }) {
  if (!(stats.n > 0 && 'mean' in stats)) return <div className="hint">empty</div>
  return (
    <>
      <div className="mono">
        max {fmt(stats.max, 1)} · min {fmt(stats.min, 1)} · avg {fmt(stats.mean, 1)} °C
      </div>
      <div className="hint">
        {stats.n.toLocaleString()} px · {stats.pct.toFixed(1)}% of frame
      </div>
    </>
  )
}
