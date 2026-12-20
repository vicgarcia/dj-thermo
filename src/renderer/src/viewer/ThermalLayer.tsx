// the thermal render, one canvas pixel per thermal pixel (css scales it up crisply). renders on
// the next animation frame so dragging a slider re-renders at most once per frame

import { useRef } from 'react'
import type { RenderSettings, ThermalFrame } from '@shared/types.ts'
import { renderThermal, type Selection, type SelectionStats } from '@core/render.ts'
import { useFrameEffect } from './useFrameEffect.ts'

type Props = {
  frame: ThermalFrame
  settings: RenderSettings
  selection: Selection
  stats: SelectionStats
  opacity: number
}

export function ThermalLayer({ frame, settings, selection, stats, opacity }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useFrameEffect(() => {
    const element = canvas.current
    if (!element) return
    const rgba = renderThermal(frame, settings, selection, stats)
    element.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba), frame.width, frame.height), 0, 0)
  }, [frame, settings, selection, stats])

  return (
    <canvas
      ref={canvas}
      className="layer thermal"
      data-testid="thermal"
      width={frame.width}
      height={frame.height}
      style={{ opacity }}
    />
  )
}
