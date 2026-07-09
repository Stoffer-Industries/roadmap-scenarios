import { test, expect, type Page } from '@playwright/test'
import type {
  CalendarRelease,
  Feature,
  FeaturePlacement,
  Milestone,
  OverviewRow,
  Project,
  Squad,
  Scenario,
  ScenarioFeatureMilestoneOverride,
} from '../frontend/src/types'
import { effectiveFeatureMilestoneId } from '../frontend/src/utils/placementCost'
import {
  computeMilestoneGroupsForRelease,
  maxGroupCompletionEndSprint,
} from '../frontend/src/utils/overviewReleaseMilestoneGroups'
import { getMilestoneGroupQuarterDiff, SPRINTS_PER_QUARTER } from '../frontend/src/utils/featureQuarterDiff'
import { formatReleaseEndDate } from '@roadmap/shared'

interface OverviewGroupExpectation {
  releaseId: string
  milestoneId: string | null
  projectId: string | null
  featureTitles: string[]
  groupQuarterDiff: number | null
  baselineFeatureCount: number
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

async function getJson<T>(page: Page, url: string): Promise<T> {
  const res = await page.request.get(url)
  expect(res.ok(), `GET ${url} failed: ${res.status()} ${await res.text()}`).toBeTruthy()
  return (await res.json()) as T
}

async function createScenarioCopyFrom(page: Page, parentScenarioName: string, newScenarioName: string): Promise<string> {
  const scenarios = await getJson<Scenario[]>(page, '/api/scenarios')
  const parent = scenarios.find((scenario) => scenario.name === parentScenarioName)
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

async function buildOverviewExpectations(page: Page, scenarioName: string): Promise<OverviewGroupExpectation[]> {
  const scenarios = await getJson<Scenario[]>(page, '/api/scenarios')
  const currentScenario = scenarios.find((scenario) => scenario.name === scenarioName)
  const baselineScenario = scenarios.find((scenario) => scenario.isDefault)
  expect(currentScenario, `Scenario "${scenarioName}" not found`).toBeTruthy()
  expect(baselineScenario, 'Default scenario not found').toBeTruthy()

  const [
    features,
    milestones,
    projects,
    overviewRows,
    currentPlacements,
    baselinePlacements,
    currentCalendarReleases,
    baselineCalendarReleases,
    currentOverrides,
    baselineOverrides,
  ] = await Promise.all([
    getJson<Feature[]>(page, '/api/features'),
    getJson<Milestone[]>(page, '/api/milestones'),
    getJson<Project[]>(page, '/api/projects'),
    getJson<OverviewRow[]>(page, '/api/overview-rows'),
    getJson<FeaturePlacement[]>(page, `/api/scenarios/${currentScenario!.id}/placements`),
    getJson<FeaturePlacement[]>(page, `/api/scenarios/${baselineScenario!.id}/placements`),
    getJson<CalendarRelease[]>(page, `/api/scenarios/${currentScenario!.id}/calendar-releases`),
    getJson<CalendarRelease[]>(page, `/api/scenarios/${baselineScenario!.id}/calendar-releases`),
    getJson<ScenarioFeatureMilestoneOverride[]>(
      page,
      `/api/scenarios/${currentScenario!.id}/feature-milestone-overrides`
    ),
    getJson<ScenarioFeatureMilestoneOverride[]>(
      page,
      `/api/scenarios/${baselineScenario!.id}/feature-milestone-overrides`
    ),
  ])

  const placementMap = new Map(currentPlacements.map((placement) => [placement.featureId, placement]))
  const baselinePlacementMap = new Map(baselinePlacements.map((placement) => [placement.featureId, placement]))
  const milestoneMap = new Map(milestones.map((milestone) => [milestone.id, milestone]))
  const projectMap = new Map(projects.map((project) => [project.id, project]))
  const currentOverrideMap = new Map(
    currentOverrides.map((override) => [override.featureId, { milestoneIdOverride: override.milestoneIdOverride }])
  )
  const baselineOverrideMap = new Map(
    baselineOverrides.map((override) => [override.featureId, { milestoneIdOverride: override.milestoneIdOverride }])
  )

  const baselineFeaturesByGroupKey = new Map<string, Feature[]>()
  for (const feature of features) {
    const baselinePlacement = baselinePlacementMap.get(feature.id)
    if (!baselinePlacement) continue
    const baselineMilestoneId = effectiveFeatureMilestoneId(
      feature,
      baselinePlacement,
      baselineOverrideMap.get(feature.id)
    )
    const key = `${baselineMilestoneId ?? 'no-milestone'}:${feature.projectId ?? 'null'}`
    const existing = baselineFeaturesByGroupKey.get(key) ?? []
    existing.push(feature)
    baselineFeaturesByGroupKey.set(key, existing)
  }

  const expectations: OverviewGroupExpectation[] = []
  for (const row of overviewRows) {
    const rowMilestoneIds: string[] = JSON.parse(row.milestoneIds || '[]')
    for (const release of currentCalendarReleases) {
      const groups = computeMilestoneGroupsForRelease(
        release,
        rowMilestoneIds,
        features,
        placementMap,
        currentCalendarReleases,
        milestoneMap,
        projectMap,
        new Set<string>(),
        currentOverrideMap
      )

      for (const group of groups) {
        const key = `${group.milestone?.id ?? 'no-milestone'}:${group.project?.id ?? 'null'}`
        const baselineGroupFeatures = baselineFeaturesByGroupKey.get(key) ?? []
        const currentEndSprint = maxGroupCompletionEndSprint(group.features, placementMap)
        const baselineEndSprint = maxGroupCompletionEndSprint(baselineGroupFeatures, baselinePlacementMap)
        const groupQuarterDiff =
          currentEndSprint != null && baselineEndSprint != null
            ? getMilestoneGroupQuarterDiff(
                currentEndSprint,
                baselineEndSprint,
                currentCalendarReleases,
                baselineCalendarReleases,
                SPRINTS_PER_QUARTER
              )
            : null

        expectations.push({
          releaseId: release.id,
          milestoneId: group.milestone?.id ?? null,
          projectId: group.project?.id ?? null,
          featureTitles: group.features.map((feature) => feature.title),
          groupQuarterDiff,
          baselineFeatureCount: baselineGroupFeatures.length,
        })
      }
    }
  }

  return expectations
}

test.describe('Quarterly Overview', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/overview')
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })
  })

  test('overview loads', async ({ page }) => {
    await expect(page).toHaveURL(/\/overview$/)
  })

  test('quarter sections visible', async ({ page }) => {
    // Overview shows Q1, Q2, Q3, Q4 or similar
    const quarterLabel = page.getByText(/Q[1-4]|quarter/i).first()
    await expect(quarterLabel).toBeVisible({ timeout: 10000 })
  })

  test('baseline label shows default scenario', async ({ page }) => {
    await expect(page.getByTestId('baseline-label')).toBeVisible({ timeout: 10000 })
    await expect(page.getByTestId('baseline-label')).toContainText('Baseline:')
    await expect(page.getByTestId('baseline-label')).toContainText(/default scenario/i)
  })

  test('approve scenario button on overview', async ({ page }) => {
    const approveBtn = page.getByTestId('approve-scenario-btn')
    await expect(approveBtn).toBeVisible({ timeout: 10000 })
    // Default scenario is selected initially — approve is disabled
    await expect(approveBtn).toBeDisabled()
  })

  test('overview group renders every feature in a multi-feature bucket', async ({ page }) => {
    const expectations = await buildOverviewExpectations(page, 'Baseline')
    const candidate = expectations.find((group) => group.featureTitles.length > 1)
    expect(candidate, 'Expected a grouped overview bucket with multiple features in baseline seed').toBeTruthy()

    const groupLocator = page.getByTestId(
      `overview-group-${candidate!.releaseId}-${candidate!.milestoneId ?? 'no-milestone'}-${candidate!.projectId ?? 'null'}`
    )
    await expect(groupLocator).toBeVisible()
    await expect(groupLocator.locator('li')).toHaveCount(candidate!.featureTitles.length)

    for (const featureTitle of candidate!.featureTitles) {
      await expect(groupLocator.getByTitle(featureTitle)).toBeVisible()
    }
  })

  test('Aggressive Edelweiss release end date uses scenario calendar override', async ({ page }) => {
    const scenarios = await getJson<Scenario[]>(page, '/api/scenarios')
    const aggressive = scenarios.find((scenario) => scenario.name === 'Aggressive')
    const baseline = scenarios.find((scenario) => scenario.isDefault)
    expect(aggressive, 'Aggressive scenario not found in seed').toBeTruthy()
    expect(baseline, 'Baseline scenario not found in seed').toBeTruthy()

    const [aggressiveReleases, baselineReleases] = await Promise.all([
      getJson<CalendarRelease[]>(page, `/api/scenarios/${aggressive!.id}/calendar-releases`),
      getJson<CalendarRelease[]>(page, `/api/scenarios/${baseline!.id}/calendar-releases`),
    ])
    const edelweissAggressive = aggressiveReleases.find((release) => release.name === 'Edelweiss release')
    const edelweissBaseline = baselineReleases.find((release) => release.name === 'Edelweiss release')
    expect(edelweissAggressive, 'Edelweiss release missing from Aggressive calendar').toBeTruthy()
    expect(edelweissBaseline, 'Edelweiss release missing from baseline calendar').toBeTruthy()
    expect(edelweissAggressive!.endSprint).toBe(19)
    expect(edelweissBaseline!.endSprint).toBe(20)

    await selectScenarioByExactName(page, 'Aggressive')
    const releaseHeader = page.getByTestId(`overview-release-${edelweissAggressive!.id}`).first()
    await expect(releaseHeader).toBeVisible()
    await expect(releaseHeader).toContainText(formatReleaseEndDate(edelweissAggressive!.endSprint))
    await expect(releaseHeader).not.toContainText(formatReleaseEndDate(edelweissBaseline!.endSprint))
    await expect(releaseHeader.getByTestId('overview-release-week-diff')).toBeVisible()
  })

  test('overview group quarter badge appears for a shifted shared bucket', async ({ page }) => {
    await selectScenarioByExactName(page, 'Aggressive')
    const expectations = await buildOverviewExpectations(page, 'Aggressive')

    const withBadge = expectations.find((group) => group.groupQuarterDiff !== null)
    expect(withBadge, 'Expected an Aggressive overview bucket with a group quarter diff').toBeTruthy()

    const withBadgeLocator = page.getByTestId(
      `overview-group-${withBadge!.releaseId}-${withBadge!.milestoneId ?? 'no-milestone'}-${withBadge!.projectId ?? 'null'}`
    )
    await expect(withBadgeLocator).toBeVisible()
    await expect(withBadgeLocator.getByTestId('overview-group-quarter-diff')).toBeVisible()
    await expect(withBadgeLocator.getByTestId('overview-group-quarter-diff')).toHaveAttribute(
      'title',
      `Group completion: ${Math.abs(withBadge!.groupQuarterDiff!)} quarter${
        Math.abs(withBadge!.groupQuarterDiff!) !== 1 ? 's' : ''
      } ${withBadge!.groupQuarterDiff! < 0 ? 'earlier' : 'later'} than Baseline`
    )

  })

  test('overview omits the group quarter badge for a branch-only milestone bucket', async ({ page }) => {
    const scenarioName = `E2E Overview Branch Only ${Date.now()}`
    const scenarioId = await createScenarioCopyFrom(page, 'Baseline', scenarioName)

    const [features, milestones, squads, copiedPlacements] = await Promise.all([
      getJson<Feature[]>(page, '/api/features'),
      getJson<Milestone[]>(page, '/api/milestones'),
      getJson<Squad[]>(page, '/api/squads'),
      getJson<FeaturePlacement[]>(page, `/api/scenarios/${scenarioId}/placements`),
    ])

    const feature = features.find((entry) => entry.title === 'Notification Templates')
    const milestone = milestones.find((entry) => entry.name === 'Post-Launch')
    const squad = squads.find((entry) => entry.name === 'Infrastructure')
    expect(feature, 'Expected Notification Templates feature in seed').toBeTruthy()
    expect(milestone, 'Expected Post-Launch milestone in seed').toBeTruthy()
    expect(squad, 'Expected Infrastructure squad in seed').toBeTruthy()

    const patchFeatureRes = await page.request.patch(`/api/features/${feature!.id}`, {
      data: {
        milestoneId: milestone!.id,
        scenarioId,
      },
    })
    expect(
      patchFeatureRes.ok(),
      `Failed to set branch-only milestone override: ${patchFeatureRes.status()} ${await patchFeatureRes.text()}`
    ).toBeTruthy()

    const updatePlacementsRes = await page.request.patch(`/api/scenarios/${scenarioId}/placements`, {
      data: {
        placements: [
          ...copiedPlacements.map((placement) => ({
            featureId: placement.featureId,
            squadId: placement.squadId,
            startSprint: placement.startSprint,
            displayOrder: placement.displayOrder,
            costSprintsOverride: placement.costSprintsOverride ?? null,
            milestoneIdOverride: placement.milestoneIdOverride ?? null,
          })),
          {
            featureId: feature!.id,
            squadId: squad!.id,
            startSprint: 0,
            displayOrder: copiedPlacements.length,
            costSprintsOverride: null,
            milestoneIdOverride: null,
          },
        ],
      },
    })
    expect(
      updatePlacementsRes.ok(),
      `Failed to update copied scenario placements: ${updatePlacementsRes.status()} ${await updatePlacementsRes.text()}`
    ).toBeTruthy()

    await page.reload()
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })
    await selectScenarioByExactName(page, scenarioName)

    const expectations = await buildOverviewExpectations(page, scenarioName)
    const withoutBadge = expectations.find((group) => group.baselineFeatureCount === 0 && group.groupQuarterDiff === null)
    expect(withoutBadge, 'Expected a branch-only overview bucket without a group quarter diff').toBeTruthy()

    const withoutBadgeLocator = page.getByTestId(
      `overview-group-${withoutBadge!.releaseId}-${withoutBadge!.milestoneId ?? 'no-milestone'}-${withoutBadge!.projectId ?? 'null'}`
    )
    await expect(withoutBadgeLocator).toBeVisible()
    await expect(withoutBadgeLocator).toContainText('Notification Templates')
    await expect(withoutBadgeLocator.getByTestId('overview-group-quarter-diff')).toHaveCount(0)
  })

  test('overview shows behind-schedule warning for late milestone group on Baseline', async ({ page }) => {
    await page.goto('/overview')
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })
    await selectScenarioByExactName(page, 'Baseline')
    await expect(page.getByTestId('overview-group-late-warning').first()).toBeVisible()
    await expect(page.getByTestId('roadmap-signal-late_vs_milestone_due').first()).toBeVisible()
  })
})
