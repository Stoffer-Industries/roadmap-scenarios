import { test, expect } from '@playwright/test'

test.describe('Settings', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/settings')
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })
  })

  test('settings loads with tabs', async ({ page }) => {
    await expect(page.getByTestId('settings-heading')).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Projects' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Milestones' })).toBeVisible()
    await expect(page.getByTestId('settings-dates-tab')).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Squads' })).toBeVisible()
  })

  test('switch to Milestones tab', async ({ page }) => {
    await page.getByRole('tab', { name: 'Milestones' }).click()
    await expect(page.getByRole('tab', { name: 'Milestones' })).toHaveAttribute('aria-selected', 'true')
  })

  test('switch to Squads tab', async ({ page }) => {
    await page.getByRole('tab', { name: 'Squads' }).click()
    await expect(page.getByRole('tab', { name: 'Squads' })).toHaveAttribute('aria-selected', 'true')
  })

  test('Projects tab shows Add Project button', async ({ page }) => {
    await page.getByRole('tab', { name: 'Projects' }).click()
    await expect(page.getByRole('button', { name: 'Add Project' })).toBeVisible()
  })

  test('Dates tab shows Add date button', async ({ page }) => {
    await page.getByTestId('settings-dates-tab').click()
    await expect(page.getByTestId('dates-add-button')).toBeVisible()
  })

  test('Dates tab lists seeded Launch due dates', async ({ page }) => {
    await page.getByTestId('settings-dates-tab').click()
    await expect(page.getByText('User Management Launch')).toBeVisible()
    await expect(page.getByText('Payments Launch')).toBeVisible()
  })

  test('create edit and delete a due date', async ({ page }) => {
    await page.getByTestId('settings-dates-tab').click()

    await page.getByTestId('dates-add-button').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('heading', { name: 'Create date' })).toBeVisible()
    await dialog.locator('select').nth(0).selectOption({ label: 'Payments' })
    await dialog.locator('select').nth(1).selectOption({ label: 'Alpha' })
    await dialog.locator('input[type="date"]').fill('2026-05-15')
    await page.getByTestId('date-modal-submit').click()
    await expect(dialog).not.toBeVisible()
    await expect(page.getByText('Payments Alpha')).toBeVisible()

    await page.getByLabel('Edit Payments Alpha due date').click()
    await expect(dialog.getByRole('heading', { name: 'Edit date' })).toBeVisible()
    await dialog.locator('input[type="date"]').fill('2026-06-01')
    await page.getByTestId('date-modal-submit').click()
    await expect(dialog).not.toBeVisible()

    page.once('dialog', (d) => d.accept())
    await page.getByLabel('Delete Payments Alpha due date').click()
    await expect(page.getByText('Payments Alpha')).not.toBeVisible()
  })
})
