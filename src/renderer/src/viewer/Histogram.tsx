// histogram of the selected pixels, bars colored as rendered (so equalization and isotherm steps
// show), with the band's ends marked. dragging across it selects a band

import { useEffect, useMemo, useRef, useState } from 'react'
import type { RenderSettings } from '@shared/types.ts'
import { histogram, type SelectionStats } from '@core/render.ts'
import { colorFn } from './colors.ts'
import { useFrameEffect } from './useFrameEffect.ts'

const HIST_BINS = 256
const NO_COLOR: [number, number, number] = [70, 70, 70] // transparent out-of-band bins
const MARKER = '#ff9f1c'

type Props = {
  settings: RenderSettings
  stats: SelectionStats
  band: { lo: number; hi: number }
  onDrag: (a: number, b: number) => void
}

export function Histogram({ settings, stats, band, onDrag }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const dragStart = useRef<number | null>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const element = canvas.current!
    const observer = new ResizeObserver(() => setWidth(element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // binning walks every selected pixel; only redo it when the selection changes
  const bins = useMemo(() => histogram(stats, HIST_BINS), [stats])

  useFrameEffect(() => {
    const element = canvas.current
    if (!element || !width) return
    const dpr = devicePixelRatio || 1
    element.width = element.clientWidth * dpr
    element.height = element.clientHeight * dpr
    const context = element.getContext('2d')!
    const w = element.width
    const h = element.height
    const color = colorFn(settings, stats, band)
    const binC = (stats.max - stats.min) / HIST_BINS
    // sqrt scale keeps the tails visible
    let peak = 0
    for (const count of bins) if (count > peak) peak = count
    peak = Math.sqrt(peak) || 1
    const barWidth = w / HIST_BINS
    context.clearRect(0, 0, w, h)
    for (let i = 0; i < HIST_BINS; i++) {
      const [r, g, b] = color(stats.min + (i + 0.5) * binC, Math.round((i / (HIST_BINS - 1)) * 255)) ?? NO_COLOR
      const barHeight = (Math.sqrt(bins[i]) / peak) * (h - 2)
      context.fillStyle = `rgb(${r},${g},${b})`
      context.fillRect(i * barWidth, h - barHeight, Math.ceil(barWidth), barHeight)
    }
    context.fillStyle = MARKER
    for (const value of [band.lo, band.hi]) context.fillRect(toX(value, w) - dpr / 2, 0, dpr, h)
  }, [settings, stats, bins, band.lo, band.hi, width])

  function toX(value: number, w: number): number {
    return ((value - stats.min) / (stats.max - stats.min || 1)) * w
  }

  function valueAt(event: React.PointerEvent): number {
    const rect = canvas.current!.getBoundingClientRect()
    return stats.min + ((event.clientX - rect.left) / rect.width) * (stats.max - stats.min)
  }

  return (
    <canvas
      ref={canvas}
      className="histogram"
      onPointerDown={(event) => {
        dragStart.current = valueAt(event)
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        if (dragStart.current !== null) onDrag(dragStart.current, valueAt(event))
      }}
      onPointerUp={() => {
        dragStart.current = null
      }}
    />
  )
}
