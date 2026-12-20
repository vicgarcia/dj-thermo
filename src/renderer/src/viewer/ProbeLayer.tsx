// probes over the stage at device resolution, plus the box being dragged

import { useRef } from 'react'
import type { ThermalFrame } from '@shared/types.ts'
import { paintProbes, type Probe } from './probes.ts'
import { useFrameEffect } from './useFrameEffect.ts'

const ACCENT = '#ff9f1c'

type Props = {
  frame: ThermalFrame
  probes: Probe[]
  show: boolean
  drag: { x0: number; y0: number; x1: number; y1: number } | null // thermal px, x1 / y1 exclusive
  width: number // css px
  height: number
}

export function ProbeLayer({ frame, probes, show, drag, width, height }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useFrameEffect(() => {
    const element = canvas.current
    if (!element) return
    const dpr = devicePixelRatio || 1
    element.width = Math.round(width * dpr)
    element.height = Math.round(height * dpr)
    const context = element.getContext('2d')!
    context.clearRect(0, 0, element.width, element.height)
    if (show) paintProbes(context, frame, probes, element.width, element.height, dpr)
    if (drag) {
      const sx = element.width / frame.width
      const sy = element.height / frame.height
      context.strokeStyle = ACCENT
      context.lineWidth = 1.5 * dpr
      context.setLineDash([5 * dpr, 3 * dpr])
      context.strokeRect(drag.x0 * sx, drag.y0 * sy, (drag.x1 - drag.x0) * sx, (drag.y1 - drag.y0) * sy)
    }
  }, [frame, probes, show, drag, width, height])

  return <canvas ref={canvas} className="layer probes" />
}
