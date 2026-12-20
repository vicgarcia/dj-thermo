// one choice in the export format picker

import type { ExportFormat } from './batch.ts'

export function FormatOption(props: {
  value: ExportFormat
  current: ExportFormat
  onPick: (value: ExportFormat) => void
  title: string
  detail: string
}) {
  const on = props.value === props.current
  return (
    <button role="radio" aria-checked={on} className={on ? 'format on' : 'format'} onClick={() => props.onPick(props.value)}>
      <b>{props.title}</b>
      <span>{props.detail}</span>
    </button>
  )
}
