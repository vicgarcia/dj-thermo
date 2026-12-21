// nothing open: open an image (or pair), open a folder, or drop either on the window. App handles
// the drop itself; this screen only glows while something is dragged over it.

import { useState } from 'react'
import { useStore } from '../state.tsx'
import './grid.css'

export function Home() {
  const { dispatch } = useStore()
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function open(pick: () => Promise<Awaited<ReturnType<typeof window.thermo.openFolder>>>) {
    setError(null)
    try {
      const scan = await pick()
      if (!scan) return
      if (!scan.shots.length) setError('No thermal images found there.')
      else dispatch({ type: 'opened', scan })
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <main
      className={dragging ? 'home dragging' : 'home'}
      onDragEnter={() => setDragging(true)}
      onDragLeave={(event) => {
        // leaving into a child still counts as over the screen
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={() => setDragging(false)}
    >
      <div className="home-card">
        <div className="home-mark" aria-hidden="true">
          <svg viewBox="0 0 48 48">
            <defs>
              <linearGradient id="home-heat" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0" stopColor="#2b0b57" />
                <stop offset="0.45" stopColor="#b5367a" />
                <stop offset="0.8" stopColor="#ff9f1c" />
                <stop offset="1" stopColor="#fcf5a4" />
              </linearGradient>
            </defs>
            <rect x="4" y="9" width="40" height="30" rx="5" fill="url(#home-heat)" />
            {/* the app icon's drone, glowing like a hot spot */}
            <g transform="translate(24 24) scale(0.05)">
              <g stroke="#fcf5a4" strokeWidth="34" strokeLinecap="round">
                <line x1="-150" y1="-150" x2="150" y2="150" />
                <line x1="150" y1="-150" x2="-150" y2="150" />
              </g>
              <g fill="#fcf5a4" fillOpacity="0.28" stroke="#fffbe0" strokeWidth="18">
                <circle cx="-150" cy="-150" r="92" />
                <circle cx="150" cy="-150" r="92" />
                <circle cx="-150" cy="150" r="92" />
                <circle cx="150" cy="150" r="92" />
              </g>
              <rect x="-78" y="-92" width="156" height="184" rx="48" fill="#fcf5a4" />
              <circle cx="0" cy="58" r="22" fill="#7a1d6e" fillOpacity="0.75" />
            </g>
          </svg>
        </div>
        <h1>dj thermo</h1>

        <div className="home-actions">
          <button className="home-action" onClick={() => open(window.thermo.openImages)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3.5" y="5" width="17" height="14" rx="2" />
              <path d="m3.5 16 5-5 4 4 2.5-2.5 5.5 5.5" />
            </svg>
            <span>
              <b>Open Image</b>
              <small>a thermal _T file, with its visual frame if you have it</small>
            </span>
            <kbd>⌘O</kbd>
          </button>
          <button className="home-action" onClick={() => open(window.thermo.openFolder)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
            </svg>
            <span>
              <b>Open Folder</b>
              <small>a whole flight, subfolders included, as a grid</small>
            </span>
            <kbd>⇧⌘O</kbd>
          </button>
        </div>

        {error && <p className="error">{error}</p>}
      </div>
    </main>
  )
}
