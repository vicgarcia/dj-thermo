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
          {/* the app icon (build/icon.svg) without its macOS padding and shadow */}
          <svg viewBox="100 100 824 824">
            <defs>
              <linearGradient id="home-heat" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0" stopColor="#1c0640" />
                <stop offset="0.38" stopColor="#7a1d6e" />
                <stop offset="0.62" stopColor="#d9436a" />
                <stop offset="0.85" stopColor="#ff9f1c" />
                <stop offset="1" stopColor="#fcf5a4" />
              </linearGradient>
              <radialGradient id="home-spot" cx="0.5" cy="0.5" r="0.5">
                <stop offset="0" stopColor="#fffbe0" />
                <stop offset="0.55" stopColor="#fcf5a4" />
                <stop offset="1" stopColor="#ffd166" />
              </radialGradient>
              <radialGradient id="home-glow" cx="0.5" cy="0.5" r="0.5">
                <stop offset="0" stopColor="#fff3b0" stopOpacity="0.75" />
                <stop offset="1" stopColor="#ff9f1c" stopOpacity="0" />
              </radialGradient>
              <clipPath id="home-tile">
                <rect x="100" y="100" width="824" height="824" rx="185" />
              </clipPath>
            </defs>
            <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#home-heat)" />
            <g clipPath="url(#home-tile)">
              <circle cx="512" cy="512" r="360" fill="url(#home-glow)" opacity="0.5" />
              <g fill="none" stroke="#fff6c8" strokeWidth="10">
                <circle cx="512" cy="512" r="345" strokeOpacity="0.12" />
                <circle cx="512" cy="512" r="290" strokeOpacity="0.2" />
              </g>
              <g transform="translate(512 512)">
                <g stroke="#fcf5a4" strokeWidth="34" strokeLinecap="round">
                  <line x1="-150" y1="-150" x2="150" y2="150" />
                  <line x1="150" y1="-150" x2="-150" y2="150" />
                </g>
                <g fill="#fcf5a4" fillOpacity="0.28" stroke="#fffbe0" strokeWidth="14">
                  <circle cx="-150" cy="-150" r="92" />
                  <circle cx="150" cy="-150" r="92" />
                  <circle cx="-150" cy="150" r="92" />
                  <circle cx="150" cy="150" r="92" />
                </g>
                <g fill="#fffbe0">
                  <circle cx="-150" cy="-150" r="20" />
                  <circle cx="150" cy="-150" r="20" />
                  <circle cx="-150" cy="150" r="20" />
                  <circle cx="150" cy="150" r="20" />
                </g>
                <rect x="-78" y="-92" width="156" height="184" rx="48" fill="url(#home-spot)" />
              </g>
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
