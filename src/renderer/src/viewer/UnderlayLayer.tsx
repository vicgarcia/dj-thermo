// the aligned visual footprint under the thermal render

import { useEffect, useRef } from 'react'

export function UnderlayLayer({ bitmap }: { bitmap: ImageBitmap }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const element = canvas.current!
    element.width = bitmap.width
    element.height = bitmap.height
    element.getContext('2d')!.drawImage(bitmap, 0, 0)
  }, [bitmap])

  return <canvas ref={canvas} className="layer underlay" />
}
