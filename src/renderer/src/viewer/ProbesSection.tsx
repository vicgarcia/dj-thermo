// probes: the shared drawing controls (point, rect, polygon, auto), the list of area and point
// probes with their readings, and the show toggle. area probes take shapes like masks do

import type { ThermalFrame } from '@shared/types.ts'
import { fmt } from './format.ts'
import { addMask, removeMask, setActive, setLabel, setVisible } from './masks.ts'
import {
  type ProbeSet,
  type ProbeTool,
  probeTemp,
  removePoint,
  setPointLabel,
  setPointVisible,
} from './probes.ts'
import { RegionItem, StatsReadings } from './RegionItem.tsx'
import { Section } from './Section.tsx'
import type { ViewerPrefs } from './session.ts'
import { ToolControls } from './ToolControls.tsx'
import { type ActiveTool, PROBE_NO_TOOL, PROBE_TOOLS } from './tools.ts'
import type { SamControl } from './useSam.ts'

type Props = {
  frame: ThermalFrame
  probes: ProbeSet
  tool: ActiveTool
  prefs: ViewerPrefs
  sam: SamControl
  hasVisual: boolean // an aligned visual is available to segment
  onTool: (tool: ActiveTool) => void
  onPrefs: (patch: Partial<ViewerPrefs>) => void
  onProbes: (probes: ProbeSet) => void
  onSamAccept: () => void
}

export function ProbesSection(props: Props) {
  const { frame, probes, tool, prefs, sam, hasVisual, onTool, onPrefs, onProbes, onSamAccept } = props
  const current = tool?.kind === 'probe' ? tool.tool : null
  const { areas } = probes
  const editAreas = (next: typeof areas) => onProbes({ ...probes, areas: next })

  return (
    <Section title="Probes">
      <ToolControls<ProbeTool>
        tools={PROBE_TOOLS}
        current={current}
        noTool={PROBE_NO_TOOL}
        subtract={prefs.probeSubtract}
        brushPx={prefs.brushPx}
        sam={sam}
        autoSource={prefs.autoSource}
        hasVisual={hasVisual}
        onAutoSource={(autoSource) => onPrefs({ autoSource })}
        onTool={(next) => onTool(next ? { kind: 'probe', tool: next } : null)}
        onSubtract={(probeSubtract) => onPrefs({ probeSubtract })}
        onBrushPx={(brushPx) => onPrefs({ brushPx })}
        onSamAccept={onSamAccept}
      />
      <div className="row">
        <button onClick={() => editAreas(addMask(areas))}>New probe</button>
      </div>
      {(areas.list.length > 0 || probes.points.length > 0) && (
        <ul className="items">
          {areas.list.map((area) => (
            <RegionItem
              key={area.id}
              kind="probe"
              id={area.id}
              label={area.label}
              active={area.id === areas.active}
              visible={!areas.hidden.includes(area.id)}
              onSelect={() => editAreas(setActive(areas, area.id))}
              onLabel={(label) => editAreas(setLabel(areas, area.id, label))}
              onVisible={(visible) => editAreas(setVisible(areas, area.id, visible))}
              onDelete={() => editAreas(removeMask(areas, area.id))}
            >
              <StatsReadings stats={area.stats} />
            </RegionItem>
          ))}
          {probes.points.map((point) => (
            <RegionItem
              key={point.id}
              kind="probe"
              id={point.id}
              label={point.label}
              visible={!probes.hiddenPoints.includes(point.id)}
              onLabel={(label) => onProbes(setPointLabel(probes, point.id, label))}
              onVisible={(visible) => onProbes(setPointVisible(probes, point.id, visible))}
              onDelete={() => onProbes(removePoint(probes, point.id))}
            >
              <div className="mono">{fmt(probeTemp(frame, point.x, point.y))} °C</div>
              <div className="hint">
                at ({point.x}, {point.y})
              </div>
            </RegionItem>
          ))}
        </ul>
      )}
      <label>
        Show probes
        <input
          type="checkbox"
          aria-label="Show probes"
          checked={prefs.showProbes}
          onChange={(event) => onPrefs({ showProbes: event.target.checked })}
        />
      </label>
    </Section>
  )
}
