// runs once before any worker. electron fetches its binary on first use rather than at install
// (requiring the package downloads it when missing), so parallel workers on a fresh checkout would
// each start the same download and trip over each other's files
import { createRequire } from 'node:module'

export default function setup(): void {
  createRequire(import.meta.url)('electron')
}
