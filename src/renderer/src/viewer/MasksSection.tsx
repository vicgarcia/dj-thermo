// mask tools (rect, polygon, brush, SAM), add / subtract, brush size and the mask list. applied
// masks limit the histogram and band to their pixels

import { addMask, type MaskSet, type MaskTool, removeMask, setActive, setApply, setVisible } from './masks.ts'
import { MaskItem } from './MaskItem.tsx'
import { Section } from './Section.tsx'
import type { ViewerPrefs } from './session.ts'
import { type ActiveTool, MASK_TOOL_INFO, MASK_TOOL_LABELS } from './tools.ts'
import type { SamControl } from './useSam.ts'

const BRUSH_MIN_PX = 1
const BRUSH_MAX_PX = 40

type Props = {
  masks: MaskSet
  tool: ActiveTool
  prefs: ViewerPrefs
  sam: SamControl
  onTool: (tool: ActiveTool) => void
  onPrefs: (patch: Partial<ViewerPrefs>) => void
  onMasks: (masks: MaskSet) => void
  onSamAccept: () => void
}

export function MasksSection({ masks, tool, prefs, sam, onTool, onPrefs, onMasks, onSamAccept }: Props) {
  const current = tool?.kind === 'mask' ? tool.tool : null

  return (
    <Section title="Masks">
      <div className="row seg">
        {(Object.keys(MASK_TOOL_LABELS) as MaskTool[]).map((name) => (
          <button
            key={name}
            className={current === name ? 'on' : ''}
            disabled={name === 'sam' && !sam.ready}
            title={name === 'sam' && !sam.ready ? sam.status : undefined}
            onClick={() => onTool(current === name ? null : { kind: 'mask', tool: name })}
          >
            {MASK_TOOL_LABELS[name]}
          </button>
        ))}
      </div>
      <div className="row seg">
        <button className={prefs.subtract ? '' : 'on'} onClick={() => onPrefs({ subtract: false })}>
          Add
        </button>
        <button className={prefs.subtract ? 'on' : ''} onClick={() => onPrefs({ subtract: true })}>
          Subtract
        </button>
      </div>
      <p className="info">{MASK_TOOL_INFO[current ?? 'none']}</p>
      {current === 'brush' && (
        <>
          <label>
            Brush size <span className="mono">{prefs.brushPx} px</span>
          </label>
          <input
            type="range"
            aria-label="Brush size"
            min={BRUSH_MIN_PX}
            max={BRUSH_MAX_PX}
            step={1}
            value={prefs.brushPx}
            onChange={(event) => onPrefs({ brushPx: Number(event.target.value) })}
          />
        </>
      )}
      {(current === 'sam' || !sam.ready) && (
        <p className="hint" data-testid="sam-status">
          {sam.status}
        </p>
      )}
      {current === 'sam' && (
        <div className="row">
          <button disabled={!sam.preview} onClick={onSamAccept}>
            Accept
          </button>
          <button onClick={sam.clear}>Clear</button>
        </div>
      )}
      <div className="row">
        <button onClick={() => onMasks(addMask(masks))}>New mask</button>
      </div>
      {masks.list.length > 0 && (
        <ul className="items">
          {masks.list.map((mask) => (
            <MaskItem
              key={mask.id}
              mask={mask}
              active={mask.id === masks.active}
              visible={!masks.hidden.includes(mask.id)}
              onSelect={() => onMasks(setActive(masks, mask.id))}
              onApply={(apply) => onMasks(setApply(masks, mask.id, apply))}
              onVisible={(visible) => onMasks(setVisible(masks, mask.id, visible))}
              onDelete={() => onMasks(removeMask(masks, mask.id))}
            />
          ))}
        </ul>
      )}
      <label>
        Show masks
        <input
          type="checkbox"
          aria-label="Show masks"
          checked={prefs.showMasks}
          onChange={(event) => onPrefs({ showMasks: event.target.checked })}
        />
      </label>
      <p className="hint">
        Applied masks limit the histogram and band to their pixels; the rest renders as out of band.
      </p>
    </Section>
  )
}
