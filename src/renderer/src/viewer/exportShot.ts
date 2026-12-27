// save the current view as a PNG, as the old viewer's Save button did: the underlay when shown,
// the thermal render, probes when shown (pipeline/compose adds the legend)

import type { RenderSettings, Shot, ThermalFrame } from '@shared/types.ts'
import { exportName, type Selection, type SelectionStats } from '@core/render.ts'
import { composeExport } from '@pipeline/compose.ts'
import { webRaster } from '../raster.ts'
import { paintProbes, type ProbeMarks } from './probes.ts'

export type ExportInput = {
  shot: Shot
  frame: ThermalFrame
  settings: RenderSettings
  selection: Selection
  stats: SelectionStats
  band: { lo: number; hi: number }
  underlay: ImageBitmap | null // null when not shown
  probes: ProbeMarks | null // null when hidden
}

// returns the written path, or null when the save dialog was cancelled
export async function exportShot(input: ExportInput): Promise<string | null> {
  const { shot, frame, settings, band, underlay, probes } = input
  const compose = {
    frame,
    settings: underlay ? settings : { ...settings, underlay: false },
    selection: input.selection,
    stats: input.stats,
    underlay,
    paintOverlay: (context: OffscreenCanvasRenderingContext2D, width: number, height: number, scale: number) =>
      probes && paintProbes(context, frame, probes, width, height, scale),
  }
  const bytes = await webRaster.encodePng(composeExport(webRaster, compose))
  return window.thermo.saveImage(exportName(shot.thermal.name, settings, band, underlay !== null), bytes)
}
