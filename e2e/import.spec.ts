import { test, expect } from '@playwright/test'

test.describe('CSV Import', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/import')
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })
  })

  test('import wizard loads', async ({ page }) => {
    await expect(page).toHaveURL(/\/import$/)
  })

  test('upload step visible', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Import Features' })).toBeVisible()
    await expect(page.getByText('Drop your CSV file here')).toBeVisible()
    await expect(page.getByText('Select CSV File')).toBeVisible()
  })
})
