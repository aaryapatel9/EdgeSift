import { test, expect } from '@playwright/test'

test('workspace routes fit small phones through desktop widths', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(90000)
  const response = await request.post('/api/v1/playground/run', {
    data: { user_prompt: 'Layout check' },
  })
  expect(response.ok()).toBeTruthy()
  for (const path of [
    '/',
    '/playground',
    '/datasets',
    '/optimize',
    '/compare',
    '/history',
    '/library',
    '/analytics',
  ]) {
    await page.goto(path)
    await expect(page.getByRole('button', { name: 'New prompt' })).toBeEnabled()
    if (path === '/' || path === '/analytics')
      await expect(
        page.getByRole('heading', { name: path === '/' ? 'Requests by day' : 'By model' }),
      ).toBeVisible()
    if (path === '/datasets') await page.getByRole('button', { name: 'Add case' }).click()
    await page.evaluate(() => document.fonts.ready)
    for (const width of [320, 375, 430, 560, 711, 768, 961, 1081, 1280, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      const dimensions = await page.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        clipped: Array.from(document.querySelectorAll<HTMLElement>('.stats-scroll,.db-table')).some(
          (el) => el.scrollWidth > el.clientWidth + 1,
        ),
        nav:
          document.querySelector('nav')!.scrollWidth - document.querySelector('nav')!.clientWidth,
      }))
      expect.soft(dimensions.width, path + ' at ' + width).toBeLessThanOrEqual(width)
      expect.soft(dimensions.nav, 'navbar at ' + width).toBeLessThanOrEqual(1)
      expect.soft(dimensions.clipped, path + ' table at ' + width).toBe(false)
      if (width === 375 || width === 320)
        await page.screenshot({
          path: testInfo.outputPath((path.slice(1) || 'home') + width + '.png'),
          fullPage: true,
        })
    }
  }
})
