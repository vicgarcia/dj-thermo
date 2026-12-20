// one grid cell: the rendered thumbnail, the file name, a T+V / T only badge, and the selected,
// focused, loading and error states

import { memo, useRef } from 'react'
import type { RenderSettings, Shot } from '@shared/types.ts'
import { useThumbnail } from './useThumbnail.ts'

type Props = {
  shot: Shot
  index: number
  // position in the grid canvas, px
  left: number
  top: number
  width: number
  height: number
  settings: RenderSettings
  thumbWidth: number // px of the requested bitmap (device pixels, bucketed)
  selected: boolean
  focused: boolean
  onPick: (index: number, event: React.MouseEvent) => void
  onOpen: (index: number) => void
}

export const ThumbCell = memo(function ThumbCell(props: Props) {
  const { shot, index, settings, thumbWidth, selected, focused } = props
  const canvas = useRef<HTMLCanvasElement>(null)
  const { status, error } = useThumbnail(canvas, shot, settings, thumbWidth, index)
  const classes = ['thumb', selected && 'selected', focused && 'focused', `is-${status}`]
  return (
    <div
      className={classes.filter(Boolean).join(' ')}
      style={{ left: props.left, top: props.top, width: props.width, height: props.height }}
      role="gridcell"
      aria-selected={selected}
      data-id={shot.id}
      title={shot.visual ? `${shot.thermal.name}\n${shot.visual.name}` : shot.thermal.name}
      onMouseDown={(event) => props.onPick(index, event)}
      onDoubleClick={() => props.onOpen(index)}
    >
      <div className="thumb-picture">
        <canvas ref={canvas} />
        {status === 'loading' && <div className="thumb-spinner" />}
        {status === 'error' && (
          <div className="thumb-error" title={error ?? undefined}>
            <span className="thumb-error-icon">!</span>
            <span>Can’t decode</span>
            <small>{error}</small>
          </div>
        )}
        <span className={shot.visual ? 'badge badge-pair' : 'badge'}>{shot.visual ? 'T+V' : 'T only'}</span>
        {selected && (
          <span className="thumb-check" aria-hidden="true">
            <svg viewBox="0 0 12 12">
              <path d="M2.5 6.2 5 8.6l4.6-5" />
            </svg>
          </span>
        )}
      </div>
      <div className="thumb-name">{shot.thermal.name}</div>
    </div>
  )
})
