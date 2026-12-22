import { describe, expect, test } from 'vitest'
import { fileManager, hasMod, shortcut } from './platform.ts'

describe('shortcut', () => {
  test('macOS symbols, in apple order', () => {
    expect(shortcut('mod+o', 'darwin')).toBe('⌘O')
    expect(shortcut('mod+shift+o', 'darwin')).toBe('⇧⌘O')
    expect(shortcut('shift+mod+o', 'darwin')).toBe('⇧⌘O')
    expect(shortcut('mod+a', 'darwin')).toBe('⌘A')
    expect(shortcut('mod+click', 'darwin')).toBe('⌘-click')
    expect(shortcut('shift+click', 'darwin')).toBe('⇧-click')
    expect(shortcut('enter', 'darwin')).toBe('↵')
  })

  test('windows words, joined with +', () => {
    expect(shortcut('mod+o', 'win32')).toBe('Ctrl+O')
    expect(shortcut('mod+shift+o', 'win32')).toBe('Ctrl+Shift+O')
    expect(shortcut('shift+mod+o', 'win32')).toBe('Ctrl+Shift+O')
    expect(shortcut('mod+click', 'win32')).toBe('Ctrl+click')
    expect(shortcut('shift+click', 'win32')).toBe('Shift+click')
    expect(shortcut('mod+ctrl+e', 'win32')).toBe('Ctrl+E')
    expect(shortcut('enter', 'win32')).toBe('Enter')
  })
})

describe('hasMod', () => {
  const meta = { metaKey: true, ctrlKey: false }
  const ctrl = { metaKey: false, ctrlKey: true }

  test('is ⌘ on macOS and Ctrl elsewhere', () => {
    expect(hasMod(meta, 'darwin')).toBe(true)
    expect(hasMod(ctrl, 'darwin')).toBe(false)
    expect(hasMod(ctrl, 'win32')).toBe(true)
    expect(hasMod(meta, 'win32')).toBe(false)
  })
})

test('fileManager', () => {
  expect(fileManager('darwin')).toBe('Finder')
  expect(fileManager('win32')).toBe('Explorer')
})
