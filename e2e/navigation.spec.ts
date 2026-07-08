import { test, expect } from '@playwright/test'

test.describe('Navigation & Layout', () => {
  test('redirects / to /list', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/list$/)
  })

  test('header displays app title', async ({ page }) => {
    await page.goto('/list')
    await expect(page.getByRole('heading', { name: 'Roadmap Scenarios' })).toBeVisible()
  })

  test('all nav links are present', async ({ page }) => {
    await page.goto('/list')
    const nav = page.getByTestId('main-nav')
    await expect(nav.getByRole('link', { name: 'List' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Calendar' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Overview' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Import' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Settings' })).toBeVisible()
  })

  test('navigate to List', async ({ page }) => {
    await page.goto('/calendar')
    await page.getByTestId('nav-list').click()
    await expect(page).toHaveURL(/\/list$/)
    await expect(page.getByRole('heading', { name: 'Features' })).toBeVisible()
  })

  test('navigate to Calendar', async ({ page }) => {
    await page.goto('/list')
    await page.getByTestId('nav-calendar').click()
    await expect(page).toHaveURL(/\/calendar$/)
  })

  test('navigate to Overview', async ({ page }) => {
    await page.goto('/list')
    await page.getByTestId('nav-overview').click()
    await expect(page).toHaveURL(/\/overview$/)
  })

  test('navigate to Import', async ({ page }) => {
    await page.goto('/list')
    await page.getByTestId('nav-import').click()
    await expect(page).toHaveURL(/\/import$/)
  })

  test('navigate to Settings', async ({ page }) => {
    await page.goto('/list')
    await page.getByTestId('nav-settings').click()
    await expect(page).toHaveURL(/\/settings$/)
    await expect(page.getByTestId('settings-heading')).toBeVisible()
  })

  test('active nav link is highlighted', async ({ page }) => {
    await page.goto('/calendar')
    const calendarLink = page.getByTestId('nav-calendar')
    await expect(calendarLink).toHaveClass(/bg-primary-100|text-primary-700/)
  })

  test('scenario selector visible', async ({ page }) => {
    await page.goto('/list')
    await expect(page.getByTestId('scenario-selector')).toBeVisible()
  })
})
