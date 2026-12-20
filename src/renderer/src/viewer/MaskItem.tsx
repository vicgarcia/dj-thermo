// one row of the mask list: color, name, apply / visibility toggles, delete, and its readings

import { fmt } from './format.ts'
import type { Mask } from './masks.ts'

type Props = {
  mask: Mask
  active: boolean
  visible: boolean
  onSelect: () => void
  onApply: (apply: boolean) => void
  onVisible: (visible: boolean) => void
  onDelete: () => void
}

export function MaskItem({ mask, active, visible, onSelect, onApply, onVisible, onDelete }: Props) {
  const { stats } = mask
  // clicks on the controls shouldn't also select the row
  const stop = (event: React.SyntheticEvent) => event.stopPropagation()
  return (
    <li className={active ? 'mask active' : 'mask'} data-mask={mask.id} onClick={onSelect}>
      <div className="head">
        <span className="swatch" style={{ background: mask.color }} />
        <b>{mask.id}</b>
        <label onClick={stop}>
          <input type="checkbox" checked={mask.apply} onChange={(event) => onApply(event.target.checked)} /> apply
        </label>
        <label onClick={stop}>
          <input type="checkbox" checked={visible} onChange={(event) => onVisible(event.target.checked)} /> show
        </label>
        <button
          title="Delete"
          onClick={(event) => {
            stop(event)
            onDelete()
          }}
        >
          ×
        </button>
      </div>
      {stats.n > 0 && 'mean' in stats ? (
        <>
          <div className="mono">
            max {fmt(stats.max, 1)} · min {fmt(stats.min, 1)} · avg {fmt(stats.mean, 1)} °C
          </div>
          <div className="hint">
            {stats.n.toLocaleString()} px · {stats.pct.toFixed(1)}% of frame
          </div>
        </>
      ) : (
        <div className="hint">empty</div>
      )}
    </li>
  )
}
