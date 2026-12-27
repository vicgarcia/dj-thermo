// the colorbar legend over the stage, at device resolution

import { useRef } from 'react'
import type { RenderSettings } from '@shared/types.ts'
import type { SelectionStats } from '@core/render.ts'
import { paintLegend } from '@pipeline/compose.ts'
import { webRaster } from '../raster.ts'
import { useFrameEffect } from './useFrameEffect.ts'

type Props = {
  settings: RenderSettings
  stats: SelectionStats
  width: number // css px
  height: number
}

export function LegendLayer({ settings, stats, width, height }: Props) {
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
    paintLegend(webRaster, context, element.width, element.height, dpr, settings, stats)
  }, [settings, stats, width, height])

  return <canvas ref={canvas} className="layer legend" />
}
