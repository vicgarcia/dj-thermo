import { defineConfig } from '@playwright/test'

// end-to-end tests drive the built app (npm run build first); no browser download is needed
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  reporter: 'list',
})
