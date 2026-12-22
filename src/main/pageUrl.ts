// what counts as the app's own page, for navigation and ipc sender checks. kept apart from
// window.ts (no electron import) so it is unit tested for both platforms.
//
// a bundled page is compared as a file path, not as url text: chromium canonicalizes file urls
// (it upper-cases a windows drive letter, file:///c:/ → file:///C:/), while node's pathToFileURL
// keeps the casing the app was launched with. a shell in c:\... (as VS Code's terminal is) would
// otherwise have main refuse every call from its own page. windows paths compare
// case-insensitively, as NTFS does

import { fileURLToPath } from 'node:url'

export type Page = { devUrl?: string; file: string }

// the dev server's origin in dev, else exactly the bundled page file (any hash or query)
export function isPageUrl(url: string, page: Page, windows = process.platform === 'win32'): boolean {
  try {
    const parsed = new URL(url)
    if (page.devUrl) return parsed.origin === new URL(page.devUrl).origin
    if (parsed.protocol !== 'file:') return false
    const path = fileURLToPath(parsed, { windows })
    return windows ? path.toLowerCase() === page.file.toLowerCase() : path === page.file
  } catch {
    return false
  }
}
