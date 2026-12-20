// point and box probes: the tools, the labeled list of readings, and the show toggle

import type { ThermalFrame } from '@shared/types.ts'
import { fmt } from './format.ts'
import { type ProbeSet, type ProbeTool, probeTemp, relabel, removeProbe } from './probes.ts'
import { Section } from './Section.tsx'
import { type ActiveTool, PROBE_TOOL_INFO } from './tools.ts'

const PROBE_TOOL_LABELS: Record<ProbeTool, string> = { point: 'Point', box: 'Box' }

type Props = {
  frame: ThermalFrame
  probes: ProbeSet
  tool: ActiveTool
  show: boolean
  onTool: (tool: ActiveTool) => void
  onShow: (show: boolean) => void
  onProbes: (probes: ProbeSet) => void
}

export function ProbesSection({ frame, probes, tool, show, onTool, onShow, onProbes }: Props) {
  const current = tool?.kind === 'probe' ? tool.tool : null
  return (
    <Section title="Probes">
      <div className="row seg">
        {(Object.keys(PROBE_TOOL_LABELS) as ProbeTool[]).map((name) => (
          <button
            key={name}
            className={current === name ? 'on' : ''}
            onClick={() => onTool(current === name ? null : { kind: 'probe', tool: name })}
          >
            {PROBE_TOOL_LABELS[name]}
          </button>
        ))}
      </div>
      <p className="info">{PROBE_TOOL_INFO[current ?? 'none']}</p>
      {probes.list.length > 0 && (
        <ul className="items">
          {probes.list.map((probe) => (
            <li key={probe.id} data-probe={probe.id}>
              <div className="head">
                <input
                  type="text"
                  aria-label={`Label for ${probe.id}`}
                  spellCheck={false}
                  value={probe.label}
                  onChange={(event) => onProbes(relabel(probes, probe.id, event.target.value))}
                />
                <button title="Remove" onClick={() => onProbes(removeProbe(probes, probe.id))}>
                  ×
                </button>
              </div>
              {probe.kind === 'point' ? (
                <>
                  <div className="mono">{fmt(probeTemp(frame, probe.x, probe.y))} °C</div>
                  <div className="hint">
                    at ({probe.x}, {probe.y})
                  </div>
                </>
              ) : (
                <>
                  <div className="mono">
                    max {fmt(probe.stats.max, 1)} · min {fmt(probe.stats.min, 1)} · avg {fmt(probe.stats.mean, 1)} °C
                  </div>
                  <div className="hint">
                    {probe.x1 - probe.x0}×{probe.y1 - probe.y0} px at ({probe.x0}, {probe.y0})
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <label>
        Show probes
        <input
          type="checkbox"
          aria-label="Show probes"
          checked={show}
          onChange={(event) => onShow(event.target.checked)}
        />
      </label>
    </Section>
  )
}
