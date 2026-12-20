// the colorbar legend over the stage, at device resolution

import { useRef } from 'react'
import type { RenderSettings } from '@shared/types.ts'
import { colorbar, type SelectionStats } from '@core/render.ts'
import { LEGEND_SAMPLES, paintLegend } from './colors.ts'
import { useFrameEffect } from './useFrameEffect.ts'

type Props = {
  settings: RenderSettings
  stats: SelectionStats
  band: { lo: number; hi: number }
  width: number // css px
  height: number
}

export function LegendLayer({ settings, stats, band, width, height }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useFrameEffect(() => {
    const element = canvas.current
    if (!element) return
    const dpr = devicePixelRatio || 1
    element.width = Math.round(width * dpr)
    element.height = Math.round(height * dpr)
    const context = element.getContext('2d')!
    context.clearRect(0, 0, element.width, element.height)
    if (!settings.legend || !width) return
    const bar = colorbar(settings, stats, LEGEND_SAMPLES)
    paintLegend(context, bar, band, element.width, element.height, dpr, settings.mode === 'iso')
  }, [settings, stats, band.lo, band.hi, width, height])

  return <canvas ref={canvas} className="layer legend" />
}
