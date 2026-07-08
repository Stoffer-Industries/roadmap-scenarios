import { test, expect, type Page } from '@playwright/test'

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

async function selectScenarioByExactName(page: Page, name: string) {
  await page.getByTestId('scenario-selector').getByRole('button').first().click()
  await page.getByRole('option', {
    name: new RegExp(`^${escapeRegex(name)}(?:\\s*\\(default\\))?$`),
  }).click()
  await expect(page.getByTestId('scenario-selector')).toContainText(name, { timeout: 10000 })
}

test.describe('Scenario Management', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/list')
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })
  })

  test('scenario selector shows a scenario', async ({ page }) => {
    const selector = page.getByTestId('scenario-selector')
    await expect(selector).toBeVisible()
    await expect(selector.getByText('Scenario:')).toBeVisible()
    // Listbox button shows selected scenario (e.g. "Baseline")
    await expect(selector.getByRole('button', { name: /Baseline|Select scenario/i })).toBeVisible()
  })

  test('create scenario opens modal', async ({ page }) => {
    await page.getByTitle('Create new scenario').click()
    // Wait for dialog content (Headless UI Transition may delay visibility)
    const dialog = page.getByRole('dialog').filter({ hasText: 'Create New Scenario' })
    await expect(dialog.getByPlaceholder(/e\.g\., Q3 Alternative/)).toBeVisible({ timeout: 10000 })
  })

  test('create simple scenario', async ({ page }) => {
    const scenarioName = `E2E Scenario ${Date.now()}`
    await page.getByTitle('Create new scenario').click()

    const dialog = page.getByRole('dialog').filter({ hasText: 'Create New Scenario' })
    const nameInput = dialog.getByPlaceholder(/e\.g\., Q3 Alternative/)
    await expect(nameInput).toBeVisible({ timeout: 10000 })
    await nameInput.fill(scenarioName)
    const createBtn = dialog.getByRole('button', { name: 'Create' })
    await expect(createBtn).toBeEnabled()

    const createResponsePromise = page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' &&
        /\/api\/scenarios(?:\?.*)?$/.test(res.url()),
    )
    await createBtn.click()
    const createResponse = await createResponsePromise
    expect(createResponse.ok(), `Create scenario failed: ${createResponse.status()} ${await createResponse.text()}`).toBeTruthy()

    await expect(dialog).toBeHidden({ timeout: 10000 })
    const scenarioButton = page.getByTestId('scenario-selector').getByRole('button').first()
    await expect(scenarioButton).toContainText(scenarioName, { timeout: 15000 })
  })

  test('rename scenario in settings', async ({ page }) => {
    const suffix = Date.now()
    const initial = `E2E Rename ${suffix}`
    const renamed = `E2E Renamed ${suffix}`

    await page.getByTitle('Create new scenario').click()
    let dialog = page.getByRole('dialog').filter({ hasText: 'Create New Scenario' })
    await expect(dialog.getByPlaceholder(/e\.g\., Q3 Alternative/)).toBeVisible({ timeout: 10000 })
    await dialog.getByPlaceholder(/e\.g\., Q3 Alternative/).fill(initial)
    await dialog.getByRole('button', { name: 'Create' }).click()
    await expect(dialog).not.toBeVisible({ timeout: 10000 })
    await expect(page.getByTestId('scenario-selector')).toContainText(initial)

    await page.getByTitle('Scenario settings').click()
    const settingsDialog = page.getByRole('dialog', { name: 'Scenario Settings' })
    const settingsNameInput = settingsDialog.getByRole('textbox', { name: 'Scenario name' })
    // Headless UI dialog root is often not "visible" to Playwright; assert on panel content instead
    await expect(settingsNameInput).toBeVisible({ timeout: 10000 })
    await settingsNameInput.fill(renamed)
    const renameResponsePromise = page.waitForResponse(
      (res) =>
        ['PATCH', 'PUT'].includes(res.request().method()) &&
        /\/api\/scenarios\/[^/]+(?:\?.*)?$/.test(res.url()),
    )
    await settingsDialog.getByRole('button', { name: 'Save Settings' }).click()
    const renameResponse = await renameResponsePromise
    expect(
      renameResponse.ok(),
      `Rename scenario failed: ${renameResponse.status()} ${await renameResponse.text()}`,
    ).toBeTruthy()
    await expect(settingsNameInput).not.toBeVisible({ timeout: 10000 })

    const selectedScenarioButton = page.getByTestId('scenario-selector').getByRole('button').first()
    await expect(selectedScenarioButton).toHaveText(renamed, { timeout: 15000 })
  })

  test('approve scenario dialog opens and cancels on overview', async ({ page }) => {
    const scenarioName = `E2E Approve ${Date.now()}`
    await page.getByTitle('Create new scenario').click()
    const createDialog = page.getByRole('dialog').filter({ hasText: 'Create New Scenario' })
    await expect(createDialog.getByPlaceholder(/e\.g\., Q3 Alternative/)).toBeVisible({ timeout: 10000 })
    await createDialog.getByPlaceholder(/e\.g\., Q3 Alternative/).fill(scenarioName)
    const createResponsePromise = page.waitForResponse(
      (res) =>
        res.request().method() === 'POST' &&
        /\/api\/scenarios(?:\?.*)?$/.test(res.url()),
    )
    await createDialog.getByRole('button', { name: 'Create' }).click()
    const createResponse = await createResponsePromise
    expect(
      createResponse.ok(),
      `Create scenario failed: ${createResponse.status()} ${await createResponse.text()}`,
    ).toBeTruthy()
    await expect(createDialog).toBeHidden({ timeout: 10000 })
    await expect(page.getByTestId('scenario-selector')).toContainText(scenarioName, { timeout: 10000 })

    await page.goto('/overview')
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })

    // Full navigation resets client state; Layout selects the default scenario, not the one we created.
    // Approve is only enabled for a non-default scenario.
    await page.getByTestId('scenario-selector').getByRole('button').first().click()
    await page.getByRole('option', { name: scenarioName, exact: true }).click()
    await expect(page.getByTestId('scenario-selector')).toContainText(scenarioName, { timeout: 10000 })

    const approveBtn = page.getByTestId('approve-scenario-btn')
    await expect(approveBtn).toBeEnabled({ timeout: 10000 })
    await approveBtn.click()

    const approveDialog = page.getByRole('dialog').filter({ hasText: 'Approve scenario' })
    await expect(approveDialog.getByText(/Changes vs previous default/i)).toBeVisible({ timeout: 10000 })
    await approveDialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(approveDialog).not.toBeVisible()
  })

  test('approve scenario dialog shows grouped change sections for Aggressive', async ({ page }) => {
    await page.goto('/overview')
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })

    await selectScenarioByExactName(page, 'Aggressive')

    const approveBtn = page.getByTestId('approve-scenario-btn')
    await expect(approveBtn).toBeEnabled({ timeout: 10000 })
    await approveBtn.click()

    const approveDialog = page.getByRole('dialog').filter({ hasText: 'Approve scenario' })
    await expect(approveDialog.getByText(/No timing, milestone, or placement changes detected/i)).toHaveCount(0)
    await expect(approveDialog.getByText('Earlier', { exact: true })).toBeVisible()
    await expect(approveDialog.getByText('Later', { exact: true })).toBeVisible()
    await expect
      .poll(async () => await approveDialog.locator('li').count())
      .toBeGreaterThan(0)

    await approveDialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(approveDialog).not.toBeVisible()
  })

  test('approve scenario dialog groups seeded branch-only placed NewFeature under milestone bucket', async ({ page }) => {
    await page.goto('/overview')
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })

    await selectScenarioByExactName(page, 'Aggressive')

    const approveBtn = page.getByTestId('approve-scenario-btn')
    await expect(approveBtn).toBeEnabled({ timeout: 10000 })
    await approveBtn.click()

    const approveDialog = page.getByRole('dialog').filter({ hasText: 'Approve scenario' })
    const earlierPanel = approveDialog.getByText('Earlier', { exact: true }).locator('xpath=..')
    const laterPanel = approveDialog.getByText('Later', { exact: true }).locator('xpath=..')
    const newFeatureMilestoneBucket = laterPanel.locator('li').filter({
      hasText: /User Management/,
    }).filter({
      hasText: /Beta/,
    }).filter({
      hasText: /\+\s*NewFeature/,
    }).first()
    const newFeaturePlacementChange = approveDialog.getByText(
      /•\s*NewFeature\s*— newly placed vs previous default/
    )

    await expect(newFeatureMilestoneBucket).toBeVisible()
    await expect(earlierPanel.getByText('NewFeature')).toHaveCount(0)
    await expect(newFeaturePlacementChange).toHaveCount(0)

    await approveDialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(approveDialog).not.toBeVisible()
  })

  test('approve scenario dialog places milestone moves in later column from Alpha to Beta', async ({ page }) => {
    await page.goto('/overview')
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })

    await selectScenarioByExactName(page, 'Aggressive')

    const approveBtn = page.getByTestId('approve-scenario-btn')
    await expect(approveBtn).toBeEnabled({ timeout: 10000 })
    await approveBtn.click()

    const approveDialog = page.getByRole('dialog').filter({ hasText: 'Approve scenario' })
    const earlierPanel = approveDialog.getByText('Earlier', { exact: true }).locator('xpath=..')
    const laterPanel = approveDialog.getByText('Later', { exact: true }).locator('xpath=..')

    await expect(laterPanel.getByText('User Authentication')).toBeVisible()
    await expect(earlierPanel.getByText('User Authentication')).toHaveCount(0)

    await approveDialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(approveDialog).not.toBeVisible()
  })

  test('approve scenario dialog places Notifications Beta bucket in later and shows both features', async ({ page }) => {
    await page.goto('/overview')
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })

    await selectScenarioByExactName(page, 'Aggressive')

    const approveBtn = page.getByTestId('approve-scenario-btn')
    await expect(approveBtn).toBeEnabled({ timeout: 10000 })
    await approveBtn.click()

    const approveDialog = page.getByRole('dialog').filter({ hasText: 'Approve scenario' })
    const earlierPanel = approveDialog.getByText('Earlier', { exact: true }).locator('xpath=..')
    const laterPanel = approveDialog.getByText('Later', { exact: true }).locator('xpath=..')
    const notificationsBetaBucket = laterPanel.locator('li').filter({
      hasText: /Notifications/,
    }).filter({
      hasText: /Beta/,
    }).first()

    await expect(notificationsBetaBucket).toBeVisible()
    await expect(notificationsBetaBucket.getByText('Notification Preferences')).toBeVisible()
    await expect(notificationsBetaBucket.getByText('Push Notifications')).toBeVisible()
    await expect(earlierPanel.getByText('Push Notifications')).toHaveCount(0)

    await approveDialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(approveDialog).not.toBeVisible()
  })
})
