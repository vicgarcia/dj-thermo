import { useEffect, useState } from 'react'

// a number input that commits on change of focus or Enter, and follows outside changes
export function BandInput({ label, value, onCommit }: { label: string; value: number; onCommit: (value: number) => void }) {
  const [text, setText] = useState(value.toFixed(2))
  useEffect(() => setText(value.toFixed(2)), [value])

  function commit() {
    const parsed = Number(text)
    if (text.trim() !== '' && Number.isFinite(parsed)) onCommit(parsed)
    else setText(value.toFixed(2))
  }

  return (
    <label>
      {label}
      <input
        type="number"
        step={0.1}
        aria-label={label}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => event.key === 'Enter' && commit()}
      />
    </label>
  )
}
