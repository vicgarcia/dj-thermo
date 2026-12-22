// launches the built app with the sample thermal image on the command line and checks that the
// viewer shows a rendered frame

import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launch, ROOT } from './app.ts'

const THERMAL = join(ROOT, 'tests', 'fixtures', 'DJI_20260920110418_0005_T_wp06.JPG')

test('opens a single thermal image in the viewer', async () => {
  const app = await launch([THERMAL])
  const page = await app.firstWindow()
  const canvas = page.locator('canvas').first()
  await expect(canvas).toBeVisible()
  await expect.poll(() => canvas.evaluate((el: HTMLCanvasElement) => el.width)).toBe(640)
  await page.screenshot({ path: join(ROOT, 'test-results', 'smoke.png') })
  await app.close()
})
