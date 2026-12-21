// probes over the stage at device resolution: area outlines with their hot and cold spots, points,
// and their labels

import { useRef } from 'react'
import type { ThermalFrame } from '@shared/types.ts'
import { paintProbes, type ProbeMarks } from './probes.ts'
import { useFrameEffect } from './useFrameEffect.ts'

type Props = {
  frame: ThermalFrame
  marks: ProbeMarks
  show: boolean
  width: number // css px
  height: number
}

export function ProbeLayer({ frame, marks, show, width, height }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useFrameEffect(() => {
    const element = canvas.current
    if (!element) return
    const dpr = devicePixelRatio || 1
    element.width = Math.round(width * dpr)
    element.height = Math.round(height * dpr)
    const context = element.getContext('2d')!
    context.clearRect(0, 0, element.width, element.height)
    if (show) paintProbes(context, frame, marks, element.width, element.height, dpr)
  }, [frame, marks, show, width, height])

  return <canvas ref={canvas} className="layer probes" />
}
