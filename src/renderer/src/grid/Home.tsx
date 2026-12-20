// nothing open: open an image (or pair), open a folder, or drop either on the window.
//
// owner: workstream F.

import { useStore } from '../state.tsx'

export function Home() {
  const { dispatch } = useStore()

  async function openImages() {
    const scan = await window.thermo.openImages()
    if (scan) dispatch({ type: 'opened', scan })
  }

  async function openFolder() {
    const scan = await window.thermo.openFolder()
    if (scan) dispatch({ type: 'opened', scan })
  }

  return (
    <main className="home">
      <h1>dj-thermo</h1>
      <p>Open a thermal image (with its visual frame, if you have it), or a whole folder.</p>
      <div className="row">
        <button onClick={openImages}>Open Image…</button>
        <button onClick={openFolder}>Open Folder…</button>
      </div>
      <p className="hint">or drop images or a folder anywhere on this window</p>
    </main>
  )
}
