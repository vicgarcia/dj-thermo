// the folder view: a thumbnail per shot, selection, filters, batch apply and batch export.
//
// owner: workstream F. placeholder until then.

import { useStore } from '../state.tsx'

export function Grid() {
  const { state, dispatch } = useStore()
  return (
    <main className="grid-placeholder">
      <p>{state.scan?.shots.length ?? 0} shots in {state.scan?.root}</p>
      <ul>
        {state.scan?.shots.map((shot) => (
          <li key={shot.id}>
            <button onClick={() => dispatch({ type: 'view', id: shot.id })}>{shot.thermal.name}</button>
          </li>
        ))}
      </ul>
    </main>
  )
}
