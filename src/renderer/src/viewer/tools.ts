// the one active drawing tool across the masks and probes panels, and the help text for each

import type { MaskTool } from './masks.ts'
import type { ProbeTool } from './probes.ts'

export type ActiveTool = { kind: 'mask'; tool: MaskTool } | { kind: 'probe'; tool: ProbeTool } | null

export const MASK_TOOL_INFO: Record<MaskTool | 'none', string> = {
  none: 'Pick a tool to draw on the image. Hold Alt to subtract.',
  rect: 'Drag a rectangle.',
  poly: 'Click to add corners; click the first corner, double-click or press Enter to close. Esc cancels.',
  brush: 'Paint over the area.',
  sam: 'Click inside an object (Alt-click to exclude a spot) or drag a box. Enter accepts, Esc clears.',
}

export const PROBE_TOOL_INFO: Record<ProbeTool | 'none', string> = {
  none: 'Pick a tool to add readings. Labels are editable and saved with exports.',
  point: 'Click to pin a reading.',
  box: 'Drag a rectangle for its max, min and mean.',
}

export const MASK_TOOL_LABELS: Record<MaskTool, string> = {
  rect: 'Rect',
  poly: 'Polygon',
  brush: 'Brush',
  sam: 'SAM',
}
