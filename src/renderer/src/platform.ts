// what the page shows or listens for differently on macOS and windows: shortcut labels, the key
// that stands for ⌘, the file manager's name. main's menu uses CmdOrCtrl accelerators, so a label
// made here always matches the menu. the platform defaults to the running app's and is a
// parameter only so tests can check both

import type { Platform } from '@shared/ipc.ts'

const current = (): Platform => window.thermo.platform

const MAC_SYMBOLS: Record<string, string> = { ctrl: '⌃', alt: '⌥', shift: '⇧', mod: '⌘' }
const WORDS: Record<string, string> = { ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', mod: 'Ctrl' }
// modifiers in each platform's own order: ⌃⌥⇧⌘ on macOS, Ctrl+Alt+Shift elsewhere
const MAC_ORDER = ['ctrl', 'alt', 'shift', 'mod']
const WORD_ORDER = ['mod', 'ctrl', 'alt', 'shift']
const MAC_KEYS: Record<string, string> = { enter: '↵', left: '←', right: '→', click: '-click' }
const WORD_KEYS: Record<string, string> = { enter: 'Enter', left: '←', right: '→', click: 'click' }

// 'mod+shift+o' → '⇧⌘O' on macOS, 'Ctrl+Shift+O' on windows; 'mod+click' → '⌘-click' / 'Ctrl+click'
export function shortcut(keys: string, platform: Platform = current()): string {
  const parts = keys.toLowerCase().split('+')
  const key = parts.pop() ?? ''
  const mods = new Set(parts)
  if (platform === 'darwin') {
    const symbols = MAC_ORDER.filter((mod) => mods.has(mod)).map((mod) => MAC_SYMBOLS[mod])
    return symbols.join('') + (MAC_KEYS[key] ?? key.toUpperCase())
  }
  const words = WORD_ORDER.filter((mod) => mods.has(mod)).map((mod) => WORDS[mod])
  // 'mod' and 'ctrl' are the same key outside macOS
  return [...new Set(words), WORD_KEYS[key] ?? key.toUpperCase()].join('+')
}

// whether the key that stands for ⌘ is held: ⌘ on macOS, Ctrl elsewhere (meta there is the
// windows key, which the OS keeps for itself)
export function hasMod(event: { metaKey: boolean; ctrlKey: boolean }, platform: Platform = current()): boolean {
  return platform === 'darwin' ? event.metaKey : event.ctrlKey
}

export function fileManager(platform: Platform = current()): string {
  return platform === 'darwin' ? 'Finder' : platform === 'win32' ? 'Explorer' : 'Files'
}
