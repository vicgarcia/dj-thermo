// path strings without node:path, for core (which runs in workers) and the renderer. paths arrive
// as the OS wrote them: '/'-separated on macOS, '\'-separated on windows. windows also accepts
// '/', and a macOS name can't contain either reliably, so both count as separators everywhere.

const isSep = (char: string | undefined) => char === '/' || char === '\\'

const lastSep = (path: string) => Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))

// without trailing separators, except a bare root: '/a/' → '/a', 'C:\' → 'C:', '/' → ''
function trimEnd(path: string): string {
  let end = path.length
  while (end > 0 && isSep(path[end - 1])) end--
  return path.slice(0, end)
}

// the folder holding `path`, without a trailing separator: 'C:\a\b.jpg' → 'C:\a', '/a.jpg' → ''
export function folderOf(path: string): string {
  return path.slice(0, Math.max(lastSep(path), 0))
}

// the last segment: '/a/b.jpg' → 'b.jpg', 'C:\photos\' → 'photos', 'C:\' → 'C:', '/' → ''
export function baseName(path: string): string {
  const trimmed = trimEnd(path)
  return trimmed.slice(lastSep(trimmed) + 1)
}

// the folder of `path` relative to `root`, in the path's own separators; '' when the file sits in
// root itself, and the whole folder when it is outside root
export function relativeFolder(root: string, path: string): string {
  const base = trimEnd(root)
  const dir = folderOf(path)
  if (dir === base) return ''
  if (dir.startsWith(base) && isSep(dir[base.length])) return dir.slice(base.length + 1)
  return dir
}
