import { defineConfig } from '@playwright/test'

// the specs that run SAM or a full visual alignment are pure cpu work: side by side they starve
// each other past their timeouts on a laptop or a ci runner, so they get one worker between them
// (and more time), while the rest run in parallel next to them
const COMPUTE = /(sam|align|cli|integration|m3t|loading)\.spec\.ts$/

// end-to-end tests drive the built app (npm run build first); no browser download is needed
export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/setup.ts',
  timeout: 60_000,
  reporter: 'list',
  projects: [
    { name: 'app', testIgnore: COMPUTE },
    { name: 'compute', testMatch: COMPUTE, workers: 1, timeout: 180_000 },
  ],
})
