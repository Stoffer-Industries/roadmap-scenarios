import { test, expect, type Page } from '@playwright/test'

interface ApiFeature {
  id: string
  title: string
  milestoneId: string | null
}

interface ApiMilestone {
  id: string
  name: string
}

interface ApiScenarioFeatureMilestoneOverride {
  featureId: string
  milestoneIdOverride: string
}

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

async function createScenarioCopyFrom(
  page: Page,
  parentScenarioName: string,
  newScenarioName: string
): Promise<string> {
  const listRes = await page.request.get('/api/scenarios')
  expect(listRes.ok()).toBeTruthy()
  const scenarios = (await listRes.json()) as Array<{ id: string; name: string }>
  const parent = scenarios.find((s) => s.name === parentScenarioName)
  expect(parent, `Parent scenario "${parentScenarioName}" not found`).toBeTruthy()

  const createRes = await page.request.post('/api/scenarios', {
    data: {
      name: newScenarioName,
      parentScenarioId: parent!.id,
    },
  })
  expect(createRes.ok(), `Failed to create scenario copy: ${createRes.status()} ${await createRes.text()}`).toBeTruthy()
  const created = (await createRes.json()) as { id: string }
  return created.id
}

async function listMilestones(page: Page): Promise<ApiMilestone[]> {
  const res = await page.request.get('/api/milestones')
  expect(res.ok(), `Failed to fetch milestones: ${res.status()} ${await res.text()}`).toBeTruthy()
  return (await res.json()) as ApiMilestone[]
}

async function getFeatureById(page: Page, id: string): Promise<ApiFeature> {
  const res = await page.request.get(`/api/features/${id}`)
  expect(res.ok(), `Failed to fetch feature ${id}: ${res.status()} ${await res.text()}`).toBeTruthy()
  return (await res.json()) as ApiFeature
}

async function getFeatureByTitle(page: Page, title: string): Promise<ApiFeature> {
  const res = await page.request.get('/api/features')
  expect(res.ok(), `Failed to fetch features: ${res.status()} ${await res.text()}`).toBeTruthy()
  const features = (await res.json()) as ApiFeature[]
  const feature = features.find((entry) => entry.title === title)
  expect(feature, `Feature "${title}" not found`).toBeTruthy()
  return feature!
}

async function getScenarioFeatureMilestoneOverrides(
  page: Page,
  scenarioId: string
): Promise<ApiScenarioFeatureMilestoneOverride[]> {
  const res = await page.request.get(`/api/scenarios/${scenarioId}/feature-milestone-overrides`)
  expect(res.ok(), `Failed to fetch scenario overrides: ${res.status()} ${await res.text()}`).toBeTruthy()
  return (await res.json()) as ApiScenarioFeatureMilestoneOverride[]
}

test.describe('List View', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/list')
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })
  })

  test('list view loads with Add Feature button', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Features' })).toBeVisible()
    await expect(page.getByTestId('add-feature-btn')).toBeVisible()
  })

  test('Add Feature opens modal', async ({ page }) => {
    await page.getByTestId('add-feature-btn').click()
    const modal = page.getByTestId('feature-modal')
    await expect(modal).toBeVisible()
    // Use role-based selectors (labels may not be associated in Headless UI)
    await expect(modal.getByRole('textbox').first()).toBeVisible()
    await expect(modal.getByRole('textbox').nth(1)).toBeVisible() // Description textarea
    await expect(modal.getByTestId('feature-cost-sprints-input')).toBeVisible()
  })

  test('create feature with minimal data', async ({ page }) => {
    await page.getByTestId('add-feature-btn').click()
    const modal = page.getByTestId('feature-modal')
    await expect(modal).toBeVisible()

    await modal.getByRole('textbox').first().fill('E2E Test Feature')
    await modal.getByRole('button', { name: 'Create' }).click()

    await expect(modal).not.toBeVisible()
    await expect(page.getByText('E2E Test Feature')).toBeVisible()
  })

  test('cancel Add Feature closes modal', async ({ page }) => {
    await page.getByTestId('add-feature-btn').click()
    await expect(page.getByTestId('feature-modal')).toBeVisible()

    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByTestId('feature-modal')).not.toBeVisible()
  })

  test('empty state when no features', async ({ page }) => {
    // Filter to non-existent project to get empty list, or check for empty message
    // With seeded data, we may see features. Check for either table or empty state.
    const emptyState = page.getByText('No features yet')
    const featuresTable = page.getByRole('table')
    await expect(emptyState.or(featuresTable)).toBeVisible()
  })

  test('filter by project', async ({ page }) => {
    const projectFilter = page.getByRole('combobox').first()
    await expect(projectFilter).toBeVisible()
    await projectFilter.selectOption({ index: 1 }) // First project option (skip "All Projects")
    // List should update - either show filtered features or empty
    await expect(page.getByRole('heading', { name: 'Features' })).toBeVisible()
  })

  test('sort by column ascending and descending', async ({ page }) => {
    await expect(page.getByRole('table')).toBeVisible()
    const costHeader = page.getByRole('columnheader', { name: /Cost \(Sprints\)/ })
    const getCosts = async () => {
      const values = await page.locator('tbody tr td:nth-child(5)').allTextContents()
      return values
        .map((v) => Number.parseInt(v.trim(), 10))
        .filter((v) => Number.isFinite(v))
    }

    await expect
      .poll(async () => await page.locator('tbody tr').count())
      .toBeGreaterThan(1)
    await costHeader.click()
    await expect
      .poll(async () => {
        const costs = await getCosts()
        return costs.every((value, i) => i === 0 || costs[i - 1] <= value)
      })
      .toBe(true)

    await costHeader.click()
    await expect
      .poll(async () => {
        const costs = await getCosts()
        return costs.every((value, i) => i === 0 || costs[i - 1] >= value)
      })
      .toBe(true)
  })

  test('cost column follows selected scenario with red/green/grey vs global default', async ({ page }) => {
    await expect(page.getByTestId('scenario-selector')).toContainText('Baseline', { timeout: 10000 })
    await expect(page.getByRole('table')).toBeVisible()

    const userAuthRow = page.locator('tbody tr').filter({ hasText: 'User Authentication' }).first()
    const profileRow = page.locator('tbody tr').filter({ hasText: 'User Profile Management' }).first()
    const userAuthCost = userAuthRow.locator('td').nth(4).locator('span')
    const profileCost = profileRow.locator('td').nth(4).locator('span')

    await expect(userAuthCost).toHaveText('3')
    await expect(userAuthCost).toHaveClass(/text-gray-600/)
    await expect(profileCost).toHaveText('2')
    await expect(profileCost).toHaveClass(/text-gray-600/)

    await selectScenarioByExactName(page, 'Aggressive')

    await expect(userAuthCost).toHaveText('5')
    await expect(userAuthCost).toHaveClass(/text-red-600/)
    await expect(profileCost).toHaveText('1')
    await expect(profileCost).toHaveClass(/text-green-600/)
  })

  test('list edit modal uses scenario cost and list updates immediately after save', async ({ page }) => {
    const scenarioName = `E2E Aggressive Copy ${Date.now()}`
    await createScenarioCopyFrom(page, 'Aggressive', scenarioName)
    await page.reload()
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })

    await selectScenarioByExactName(page, scenarioName)
    await expect(page.getByRole('table')).toBeVisible()

    const row = page.locator('tbody tr').filter({ hasText: 'User Authentication' }).first()
    const costCell = row.locator('td').nth(4).locator('span')
    await expect(costCell).toHaveText('5')

    await row.locator('td').nth(6).locator('button').first().click()
    const modal = page.getByTestId('feature-modal')
    await expect(modal).toBeVisible()

    const costInput = modal.getByTestId('feature-cost-sprints-input')
    await expect(costInput).toHaveValue('5')

    await costInput.fill('4')
    await modal.getByRole('button', { name: 'Update' }).click()
    await expect(modal).not.toBeVisible()

    await expect(costCell).toHaveText('4')
  })

  test('increasing placed feature cost from list modal pushes following feature out in same squad', async ({
    page,
  }) => {
    const scenarioName = `E2E Baseline Copy ${Date.now()}`
    const scenarioId = await createScenarioCopyFrom(page, 'Baseline', scenarioName)
    await page.reload()
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })

    await selectScenarioByExactName(page, scenarioName)
    await expect(page.getByRole('table')).toBeVisible()

    const row = page.locator('tbody tr').filter({ hasText: 'User Authentication' }).first()
    await row.locator('td').nth(6).locator('button').first().click()
    const modal = page.getByTestId('feature-modal')
    await expect(modal).toBeVisible()

    const costInput = modal.getByTestId('feature-cost-sprints-input')
    await expect(costInput).toHaveValue('3')
    const updateResponse = page.waitForResponse(
      (res) => res.request().method() === 'PATCH' && /\/api\/features\/[^/]+$/.test(res.url())
    )

    await costInput.fill('4')
    await modal.getByRole('button', { name: 'Update' }).click()
    const patchRes = await updateResponse
    expect(patchRes.ok(), `Feature update failed: ${patchRes.status()} ${await patchRes.text()}`).toBeTruthy()
    await expect(modal).not.toBeVisible()

    const placementsRes = await page.request.get(`/api/scenarios/${scenarioId}/placements`)
    expect(placementsRes.ok()).toBeTruthy()
    const updatedPlacements = (await placementsRes.json()) as Array<{
      feature: { title: string }
      startSprint: number
    }>
    const profilePlacement = updatedPlacements.find((p) => p.feature.title === 'User Profile Management')
    expect(profilePlacement, 'Expected User Profile Management placement in copied scenario').toBeTruthy()
    expect(profilePlacement!.startSprint).toBe(4)
  })

  test('baseline scenario: cost field disabled for placed feature in edit modal', async ({ page }) => {
    await expect(page.getByTestId('scenario-selector')).toContainText('Baseline', { timeout: 10000 })
    await expect(page.getByRole('table')).toBeVisible()

    const row = page.locator('tbody tr').filter({ hasText: 'User Authentication' }).first()
    await row.locator('td').nth(6).locator('button').first().click()
    const modal = page.getByTestId('feature-modal')
    await expect(modal).toBeVisible()

    const costInput = modal.getByTestId('feature-cost-sprints-input')
    await expect(costInput).toBeDisabled()
    await expect(modal.getByText(/Roadmap cost is per scenario for placed features on the baseline/i)).toBeVisible()
  })

  test('baseline create omits milestone field and branch edit stores milestone only on that scenario', async ({
    page,
  }) => {
    const title = `E2E Branch Milestone Edit ${Date.now()}`
    const [milestone] = await listMilestones(page)
    expect(milestone, 'Expected at least one milestone from seed data').toBeTruthy()

    await page.getByTestId('add-feature-btn').click()
    const createModal = page.getByTestId('feature-modal')
    await expect(createModal).toBeVisible()
    await expect(createModal.locator('label').filter({ hasText: 'Milestone' })).toHaveCount(0)

    await createModal.getByRole('textbox').first().fill(title)
    await createModal.getByRole('button', { name: 'Create' }).click()
    await expect(createModal).not.toBeVisible()

    const created = await getFeatureByTitle(page, title)
    expect(created.milestoneId).toBeNull()

    const scenarioName = `E2E Baseline Milestone Copy ${Date.now()}`
    const scenarioId = await createScenarioCopyFrom(page, 'Baseline', scenarioName)
    await page.reload()
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })

    await selectScenarioByExactName(page, scenarioName)
    const row = page.locator('tbody tr').filter({ hasText: title }).first()
    await expect(row).toBeVisible()
    await expect(row.locator('td').nth(3)).toHaveText('-')

    await row.locator('td').nth(6).locator('button').first().click()
    const editModal = page.getByTestId('feature-modal')
    await expect(editModal).toBeVisible()
    await editModal.locator('select').nth(1).selectOption(milestone.id)

    const updateResponse = page.waitForResponse(
      (res) => res.request().method() === 'PATCH' && res.url().endsWith(`/api/features/${created.id}`)
    )
    await editModal.getByRole('button', { name: 'Update' }).click()
    const patchRes = await updateResponse
    expect(patchRes.ok(), `Feature update failed: ${patchRes.status()} ${await patchRes.text()}`).toBeTruthy()
    await expect(editModal).not.toBeVisible()

    await expect(row.locator('td').nth(3)).toContainText(milestone.name)

    const updatedFeature = await getFeatureById(page, created.id)
    expect(updatedFeature.milestoneId).toBeNull()
    const scenarioOverrides = await getScenarioFeatureMilestoneOverrides(page, scenarioId)
    expect(scenarioOverrides.find((entry) => entry.featureId === created.id)?.milestoneIdOverride).toBe(milestone.id)

    await selectScenarioByExactName(page, 'Baseline')
    const baselineRow = page.locator('tbody tr').filter({ hasText: title }).first()
    await expect(baselineRow).toBeVisible()
    await expect(baselineRow.locator('td').nth(3)).toHaveText('-')
  })

  test('branch create can assign an unplaced milestone without changing the baseline feature milestone', async ({
    page,
  }) => {
    const [milestone] = await listMilestones(page)
    expect(milestone, 'Expected at least one milestone from seed data').toBeTruthy()

    const scenarioName = `E2E Branch Milestone Create ${Date.now()}`
    const scenarioId = await createScenarioCopyFrom(page, 'Baseline', scenarioName)
    await page.reload()
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })

    await selectScenarioByExactName(page, scenarioName)
    await page.getByTestId('add-feature-btn').click()
    const modal = page.getByTestId('feature-modal')
    await expect(modal).toBeVisible()
    await expect(modal.locator('label').filter({ hasText: 'Milestone' })).toHaveCount(1)

    const title = `E2E Branch Milestone Create ${Date.now()}`
    await modal.getByRole('textbox').first().fill(title)
    await modal.locator('select').nth(1).selectOption(milestone.id)
    await modal.getByRole('button', { name: 'Create' }).click()
    await expect(modal).not.toBeVisible()

    const created = await getFeatureByTitle(page, title)
    expect(created.milestoneId).toBeNull()

    const scenarioOverrides = await getScenarioFeatureMilestoneOverrides(page, scenarioId)
    expect(scenarioOverrides.find((entry) => entry.featureId === created.id)?.milestoneIdOverride).toBe(milestone.id)

    const branchRow = page.locator('tbody tr').filter({ hasText: title }).first()
    await expect(branchRow).toBeVisible()
    await expect(branchRow.locator('td').nth(3)).toContainText(milestone.name)

    await selectScenarioByExactName(page, 'Baseline')
    const baselineRow = page.locator('tbody tr').filter({ hasText: title }).first()
    await expect(baselineRow).toBeVisible()
    await expect(baselineRow.locator('td').nth(3)).toHaveText('-')
  })
})
