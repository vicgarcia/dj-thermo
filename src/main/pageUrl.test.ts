import { describe, expect, test } from 'vitest'
import { isPageUrl } from './pageUrl.ts'

describe('isPageUrl', () => {
  test('macOS: exactly the bundled page, with any hash or query', () => {
    const page = { file: '/Applications/dj thermo.app/Contents/Resources/app.asar/out/renderer/index.html' }
    const url = 'file:///Applications/dj%20thermo.app/Contents/Resources/app.asar/out/renderer/index.html'
    expect(isPageUrl(url, page, false)).toBe(true)
    expect(isPageUrl(`${url}#grid`, page, false)).toBe(true)
    expect(isPageUrl(`${url}?a=1`, page, false)).toBe(true)
    expect(isPageUrl(url.replace('index.html', 'other.html'), page, false)).toBe(false)
    expect(isPageUrl(url.replace('/Applications', '/applications'), page, false)).toBe(false)
  })

  test('windows: chromium upper-cases the drive letter the app was launched with', () => {
    // launched from a shell in c:\..., as VS Code's terminal is
    const page = { file: 'c:\\Users\\me\\dj-thermo\\out\\renderer\\index.html' }
    expect(isPageUrl('file:///C:/Users/me/dj-thermo/out/renderer/index.html', page, true)).toBe(true)
    expect(isPageUrl('file:///c:/Users/me/dj-thermo/out/renderer/index.html#x', page, true)).toBe(true)
    expect(isPageUrl('file:///C:/Users/me/dj-thermo/out/renderer/other.html', page, true)).toBe(false)
    expect(isPageUrl('file:///D:/Users/me/dj-thermo/out/renderer/index.html', page, true)).toBe(false)
  })

  test('windows: spaces and non-ascii names in the install path', () => {
    const page = { file: 'C:\\Users\\José\\AppData\\Local\\Programs\\dj thermo\\resources\\app.asar\\out\\renderer\\index.html' }
    const url = 'file:///C:/Users/Jos%C3%A9/AppData/Local/Programs/dj%20thermo/resources/app.asar/out/renderer/index.html'
    expect(isPageUrl(url, page, true)).toBe(true)
  })

  test('dev: the dev server origin, any path', () => {
    const page = { devUrl: 'http://localhost:5173', file: '/x/index.html' }
    expect(isPageUrl('http://localhost:5173/', page)).toBe(true)
    expect(isPageUrl('http://localhost:5173/src/main.tsx', page)).toBe(true)
    expect(isPageUrl('http://localhost:5174/', page)).toBe(false)
    expect(isPageUrl('file:///x/index.html', page)).toBe(false)
  })

  test('anything else is refused', () => {
    const page = { file: '/x/index.html' }
    for (const url of ['https://example.com', 'about:blank', 'devtools://devtools', '', 'not a url']) {
      expect(isPageUrl(url, page, false)).toBe(false)
    }
  })
})
