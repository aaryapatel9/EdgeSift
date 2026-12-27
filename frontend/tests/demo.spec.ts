import { expect, test } from '@playwright/test'

test('the README dataset reproduces and isolates the codename failure', async ({ page }) => {
  await page.goto('/datasets')
  await page.locator('input[type=file]').setInputFiles('../examples/release-notes.json')
  await expect(page.getByLabel('Case name 4')).toHaveValue('Internal codename')
  const run = page.getByRole('button', { name: 'Run dataset' })
  await run.click()
  await expect(page.getByText('3 passed · 1 failed · 0 errors')).toBeVisible()
  await page.getByRole('button', { name: 'Failures & errors only' }).click()
  await page.getByText('Reduce failure', { exact: true }).click()
  await page.getByRole('button', { name: 'Start reduction' }).click()
  await expect(page.locator('.reduction-result > pre')).toHaveText('ORBIT')
  await page.getByRole('button', { name: 'Add as new case' }).click()
  await run.click()
  await expect(page.getByText('3 passed · 2 failed · 0 errors')).toBeVisible()
})
