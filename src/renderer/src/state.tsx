// app state: what is open, which screen shows, the grid selection, and each shot's render settings.
// in memory only; nothing is saved between runs (the outputs are the exported images).
//
// screens: home (nothing open) -> grid (a folder or several shots) -> viewer (one shot).
// opening a single image or pair goes straight to the viewer.

import { createContext, useContext, useReducer, type Dispatch, type ReactNode } from 'react'
import {
  DEFAULT_RENDER_SETTINGS,
  type ImageEntry,
  type RenderSettings,
  type ScanResult,
  type Shot,
} from '@shared/types.ts'

export type Screen = 'home' | 'grid' | 'viewer'

export type AppState = {
  screen: Screen
  scan: ScanResult | null
  currentId: string | null // the shot in the viewer
  selectedIds: string[] // grid selection, in click order
  // settings for shots that have been changed or batch-applied; others use `defaults`
  settings: Record<string, RenderSettings>
  // what new and untouched shots render with; a batch-apply to every shot also updates it
  defaults: RenderSettings
}

export type Action =
  | { type: 'opened'; scan: ScanResult }
  | { type: 'close' }
  | { type: 'view'; id: string }
  | { type: 'show-grid' }
  | { type: 'step'; delta: 1 | -1 }
  | { type: 'set-visual'; id: string; visual: ImageEntry }
  | { type: 'select'; ids: string[] }
  | { type: 'set-settings'; id: string; settings: RenderSettings }
  | { type: 'apply-settings'; ids: string[]; settings: RenderSettings }

export const initialState: AppState = {
  screen: 'home',
  scan: null,
  currentId: null,
  selectedIds: [],
  settings: {},
  defaults: DEFAULT_RENDER_SETTINGS,
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'opened': {
      // nothing usable: main has already shown a warning, so keep what is on screen
      if (action.scan.shots.length === 0) return state
      const single = action.scan.shots.length === 1
      return {
        ...initialState,
        defaults: state.defaults,
        scan: action.scan,
        screen: single ? 'viewer' : 'grid',
        currentId: single ? action.scan.shots[0].id : null,
      }
    }
    case 'close':
      return { ...initialState, defaults: state.defaults }
    case 'view':
      return { ...state, screen: 'viewer', currentId: action.id }
    case 'show-grid':
      // a single opened image has no grid to go back to
      return state.scan && state.scan.shots.length > 1 ? { ...state, screen: 'grid' } : state
    case 'step': {
      const shots = state.scan?.shots ?? []
      const at = shots.findIndex((shot) => shot.id === state.currentId)
      if (at < 0) return state
      const next = shots[(at + action.delta + shots.length) % shots.length]
      return { ...state, currentId: next.id }
    }
    case 'set-visual': {
      // the visual picked in the viewer's Image panel; the shot keeps its id, so its settings stay
      if (!state.scan) return state
      const shots = state.scan.shots.map((shot) => (shot.id === action.id ? { ...shot, visual: action.visual } : shot))
      return { ...state, scan: { ...state.scan, shots } }
    }
    case 'select':
      return { ...state, selectedIds: action.ids }
    case 'set-settings':
      return { ...state, settings: { ...state.settings, [action.id]: action.settings } }
    case 'apply-settings': {
      const settings = { ...state.settings }
      for (const id of action.ids) settings[id] = action.settings
      // only a batch over every shot changes what untouched shots render with
      const all = (state.scan?.shots.length ?? 0) === action.ids.length
      return { ...state, settings, defaults: all ? action.settings : state.defaults }
    }
  }
}

export function settingsFor(state: AppState, id: string): RenderSettings {
  return state.settings[id] ?? state.defaults
}

export function currentShot(state: AppState): Shot | null {
  return state.scan?.shots.find((shot) => shot.id === state.currentId) ?? null
}

const StoreContext = createContext<{ state: AppState; dispatch: Dispatch<Action> } | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState)
  return <StoreContext.Provider value={{ state, dispatch }}>{children}</StoreContext.Provider>
}

export function useStore() {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useStore outside StoreProvider')
  return store
}
