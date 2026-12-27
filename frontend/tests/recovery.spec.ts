import { expect, test } from '@playwright/test'

test('dashboard can retry workspace setup on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 })
  await page.route('**/api/v1/models', route => route.fulfill({ status: 503 }), { times: 1 })
  await page.goto('/')
  const retry = page.getByRole('button', { name: 'Retry setup' })
  await expect(retry).toBeInViewport()
  const loaded = page.waitForResponse(r => r.url().endsWith('/api/v1/models') && r.ok())
  await retry.click()
  await loaded
  await expect(retry).toBeHidden()
})

test('mobile users see a failed run and can retry without losing the prompt', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 })
  await page.route(
    '**/api/v1/playground/run',
    (route) => route.fulfill({ status: 503, json: { detail: 'Temporary failure' } }),
    { times: 1 },
  )
  await page.goto('/playground')
  const prompt = page.getByLabel(/^User prompt/)
  await prompt.fill('Retry this prompt')
  const run = page.getByRole('button', { name: /Run flow/ })
  await run.click()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Temporary failure')
  await expect(alert).toBeInViewport()
  await expect(prompt).toHaveValue('Retry this prompt')
  await run.click()
  await expect(alert).toBeHidden()
  await expect(page.getByRole('article')).toContainText('Retry this prompt')
})

test('edits mark previous responses and cancelling a replacement protects the draft', async ({
  page,
}) => {
  await page.goto('/playground')
  const prompt = page.getByLabel(/^User prompt/)
  await prompt.fill('Version one')
  await expect(page.getByRole('button', { name: /Run flow/ })).toBeEnabled()
  await prompt.press('Control+Enter')
  await expect(page.getByRole('article')).toContainText('Version one')
  await prompt.fill('Version two')
  await expect(page.getByText(/Previous response/)).toBeVisible()
  await page.getByRole('link', { name: 'Dashboard' }).click()
  page.once('dialog', (dialog) => dialog.dismiss())
  await page.getByRole('button', { name: 'New prompt' }).click()
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await page.getByRole('link', { name: 'Playground' }).click()
  await expect(prompt).toHaveValue('Version two')
  await prompt.press('Control+Enter')
  await expect(page.getByRole('article')).toContainText('Version two')
  await expect(page.getByText(/Previous response/)).toBeHidden()
})

test('the offline starter opens in Mock without sending a prompt', async ({ page }) => {
  await page.route('**/api/v1/analytics?*', (route) =>
    route.fulfill({ json: { summary: { calls: 0 } } }),
  )
  let calls = 0
  page.on('request', (req) => {
    if (req.url().endsWith('/playground/run')) calls++
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Classify feedback', exact: true }).click()
  await expect(page.getByLabel('Provider', { exact: true })).toHaveValue('mock')
  await expect(page.getByPlaceholder('Enter feedback')).toBeVisible()
  expect(calls).toBe(0)
})
