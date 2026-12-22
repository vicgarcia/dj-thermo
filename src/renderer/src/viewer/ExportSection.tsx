// save the current view as PNG (⌘E, Ctrl+E on windows) or as an R-JPEG that keeps the thermal data

import { shortcut } from '../platform.ts'
import type { ExportKind } from './exportShot.ts'
import { Section } from './Section.tsx'

type Props = {
  busy: boolean
  message: { text: string; error: boolean } | null
  onExport: (kind: ExportKind) => void
}

export function ExportSection({ busy, message, onExport }: Props) {
  return (
    <Section title="Export">
      <div className="row split">
        <button disabled={busy} title={shortcut('mod+e')} onClick={() => onExport('png')}>
          Save PNG
        </button>
        <button disabled={busy} onClick={() => onExport('rjpeg')}>
          Save R-JPEG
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
