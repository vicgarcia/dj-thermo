// the one active drawing tool across the masks and probes panels, which tools each panel offers,
// and the help text for each. masks and probes draw shapes the same way, but mask shapes go into
// the selected mask (add or subtract) while each probe shape is a new probe; masks also get the
// brush, probes also get the point

import type { RegionTool } from './masks.ts'
import type { ProbeTool } from './probes.ts'

export type ActiveTool = { kind: 'mask'; tool: RegionTool } | { kind: 'probe'; tool: ProbeTool } | null
export type AnyTool = RegionTool | ProbeTool

export const MASK_TOOLS: RegionTool[] = ['rect', 'poly', 'brush', 'auto']
export const PROBE_TOOLS: ProbeTool[] = ['point', 'rect', 'poly', 'auto']

export const TOOL_LABELS: Record<AnyTool, string> = {
  point: 'Point',
  rect: 'Rect',
  poly: 'Polygon',
  brush: 'Brush',
  auto: 'Auto',
}

export const TOOL_INFO: Record<AnyTool, string> = {
  point: 'Click to pin a reading.',
  rect: 'Drag a rectangle.',
  poly: 'Click to add corners; click the first corner, double-click or press Enter to close. Esc cancels.',
  brush: 'Paint over the area.',
  auto: 'Click inside an object (Alt-click to exclude a spot) or drag a box. Enter accepts, Esc clears.',
}

export const MASK_NO_TOOL =
  'Pick a tool to draw on the image. Shapes go into the selected mask (a new one when none is). Hold Alt to subtract.'
export const PROBE_NO_TOOL =
  'Pick a tool. Point pins a reading; each shape becomes an area probe with its max, min and mean. Labels are editable and saved with exports.'
