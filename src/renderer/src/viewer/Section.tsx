// a collapsible panel section. which ones are closed is remembered across launches, as the old
// viewer did per browser

import { type ReactNode, useState } from 'react'

const STORAGE_KEY = 'collapsedPanels'

function readClosed(): string[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as string[]
  } catch {
    return []
  }
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(() => readClosed().includes(title))

  function toggle() {
    const next = !collapsed
    setCollapsed(next)
    const closed = readClosed().filter((other) => other !== title)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next ? [...closed, title] : closed))
    } catch {
      // storage is a convenience; the panel still toggles
    }
  }

  return (
    <section className={collapsed ? 'panel collapsed' : 'panel'} data-section={title}>
      <h2
        role="button"
        tabIndex={0}
        aria-expanded={!collapsed}
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            toggle()
          }
        }}
      >
        {title}
        <svg viewBox="0 0 12 12" aria-hidden="true">
          <path
            d="M2.5 4.5 6 8l3.5-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </h2>
      {!collapsed && children}
    </section>
  )
}
