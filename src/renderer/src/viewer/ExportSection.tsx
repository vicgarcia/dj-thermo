// save the current view as a PNG (⌘E, Ctrl+E on windows)

import { shortcut } from '../platform.ts'
import { Section } from './Section.tsx'

type Props = {
  busy: boolean
  message: { text: string; error: boolean } | null
  onExport: () => void
}

export function ExportSection({ busy, message, onExport }: Props) {
  return (
    <Section title="Export">
      <div className="row split">
        <button disabled={busy} title={shortcut('mod+e')} onClick={onExport}>
          Save PNG
        </button>
      </div>
      {message && (
        <p className={message.error ? 'hint error' : 'hint'} role="status">
          {message.text}
        </p>
      )}
    </Section>
  )
}
