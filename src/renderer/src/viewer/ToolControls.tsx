// the drawing controls both the masks and probes panels show: their tools, add / subtract, help for
// the picked tool, the brush size (masks) and the auto (segment anything) status and buttons

import { TOOL_INFO, TOOL_LABELS, type AnyTool } from './tools.ts'
import type { SamControl } from './useSam.ts'

const BRUSH_MIN_PX = 1
const BRUSH_MAX_PX = 40

type Props<T extends AnyTool> = {
  tools: T[]
  current: T | null
  noTool: string // help text while no tool of this panel is picked
  subtract: boolean
  brushPx: number
  sam: SamControl
  onTool: (tool: T | null) => void
  onSubtract: (subtract: boolean) => void
  onBrushPx: (brushPx: number) => void
  onSamAccept: () => void
}

export function ToolControls<T extends AnyTool>(props: Props<T>) {
  const { tools, current, sam } = props
  return (
    <>
      <div className="row seg">
        {tools.map((name) => (
          <button
            key={name}
            className={current === name ? 'on' : ''}
            disabled={name === 'auto' && !sam.ready}
            title={name === 'auto' && !sam.ready ? sam.status : undefined}
            onClick={() => props.onTool(current === name ? null : name)}
          >
            {TOOL_LABELS[name]}
          </button>
        ))}
      </div>
      <div className="row seg">
        <button
          className={props.subtract ? '' : 'on'}
          disabled={current === 'point'}
          onClick={() => props.onSubtract(false)}
        >
          Add
        </button>
        <button
          className={props.subtract ? 'on' : ''}
          disabled={current === 'point'}
          onClick={() => props.onSubtract(true)}
        >
          Subtract
        </button>
      </div>
      <p className="info">{current ? TOOL_INFO[current] : props.noTool}</p>
      {current === 'brush' && (
        <>
          <label>
            Brush size <span className="mono">{props.brushPx} px</span>
          </label>
          <input
            type="range"
            aria-label="Brush size"
            min={BRUSH_MIN_PX}
            max={BRUSH_MAX_PX}
            step={1}
            value={props.brushPx}
            onChange={(event) => props.onBrushPx(Number(event.target.value))}
          />
        </>
      )}
      {(current === 'auto' || !sam.ready) && (
        <p className="hint" data-testid="sam-status">
          {sam.status}
        </p>
      )}
      {current === 'auto' && (
        <div className="row">
          <button disabled={!sam.preview} onClick={props.onSamAccept}>
            Accept
          </button>
          <button onClick={sam.clear}>Clear</button>
        </div>
      )}
    </>
  )
}
