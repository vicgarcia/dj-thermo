// masks: the shared drawing controls (rect, polygon, brush, auto), the mask list and the show
// toggle. applied masks limit the histogram and band to their pixels

import { addMask, type MaskSet, type RegionTool, removeMask, setActive, setApply, setLabel, setVisible } from './masks.ts'
import { RegionItem, StatsReadings } from './RegionItem.tsx'
import { Section } from './Section.tsx'
import type { ViewerPrefs } from './session.ts'
import { ToolControls } from './ToolControls.tsx'
import { type ActiveTool, MASK_NO_TOOL, MASK_TOOLS } from './tools.ts'
import type { SamControl } from './useSam.ts'

type Props = {
  masks: MaskSet
  tool: ActiveTool
  prefs: ViewerPrefs
  sam: SamControl
  hasVisual: boolean // an aligned visual is available to segment
  onTool: (tool: ActiveTool) => void
  onPrefs: (patch: Partial<ViewerPrefs>) => void
  onMasks: (masks: MaskSet) => void
  onSamAccept: () => void
}

export function MasksSection({ masks, tool, prefs, sam, hasVisual, onTool, onPrefs, onMasks, onSamAccept }: Props) {
  const current = tool?.kind === 'mask' ? tool.tool : null

  return (
    <Section title="Masks">
      <ToolControls<RegionTool>
        tools={MASK_TOOLS}
        current={current}
        noTool={MASK_NO_TOOL}
        subtract={prefs.subtract}
        brushPx={prefs.brushPx}
        sam={sam}
        autoSource={prefs.autoSource}
        hasVisual={hasVisual}
        onAutoSource={(autoSource) => onPrefs({ autoSource })}
        onTool={(next) => onTool(next ? { kind: 'mask', tool: next } : null)}
        onSubtract={(subtract) => onPrefs({ subtract })}
        onBrushPx={(brushPx) => onPrefs({ brushPx })}
        onSamAccept={onSamAccept}
      />
      <div className="row">
        <button onClick={() => onMasks(addMask(masks))}>New mask</button>
      </div>
      {masks.list.length > 0 && (
        <ul className="items">
          {masks.list.map((mask) => (
            <RegionItem
              key={mask.id}
              kind="mask"
              id={mask.id}
              label={mask.label}
              color={mask.color}
              active={mask.id === masks.active}
              visible={!masks.hidden.includes(mask.id)}
              apply={mask.apply}
              onSelect={() => onMasks(setActive(masks, mask.id))}
              onLabel={(label) => onMasks(setLabel(masks, mask.id, label))}
              onApply={(apply) => onMasks(setApply(masks, mask.id, apply))}
              onVisible={(visible) => onMasks(setVisible(masks, mask.id, visible))}
              onDelete={() => onMasks(removeMask(masks, mask.id))}
            >
              <StatsReadings stats={mask.stats} />
            </RegionItem>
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
