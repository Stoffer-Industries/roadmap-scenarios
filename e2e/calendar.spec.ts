import { test, expect, type Page } from '@playwright/test'
import { subMonths } from 'date-fns'
import { sprintIndexForDate } from '@roadmap/shared'

const SPRINT_WIDTH_MONTH = 60
const TOTAL_SPRINTS = 56

/** Matches default scroll: anchor = one calendar month before `now`, month zoom sprint width. */
function expectedDefaultScrollLeft(now: Date): number {
  const anchorDate = subMonths(now, 1)
  const anchorSprint = sprintIndexForDate(anchorDate, TOTAL_SPRINTS, now.getFullYear())
  return anchorSprint * SPRINT_WIDTH_MONTH
}

/** Sprint column center within the timeline area (matches CalendarView `sprintIndexForDate`). */
async function dueDateMarkerCenterPx(
  page: Page,
  dueDateYmd: string,
  sprintWidth: number,
  totalSprints: number,
): Promise<number> {
  return page.evaluate(
    ({ ymd, width, maxSprints }) => {
      const timelineStart = new Date(new Date().getFullYear(), 0, 1)
      const due = new Date(`${ymd}T12:00:00.000Z`)
      const elapsedDays = (due.getTime() - timelineStart.getTime()) / (1000 * 60 * 60 * 24)
      const sprint = Math.max(0, Math.min(maxSprints - 1, Math.floor(elapsedDays / 14)))
      return sprint * width + width / 2
    },
    { ymd: dueDateYmd, width: sprintWidth, maxSprints: totalSprints },
  )
}

/**
 * The default scenario is read-only: feature cards use disabled draggables (aria-disabled),
 * so Playwright click/drag requires a non-default scenario. Duplicate is seed-agnostic.
 */
async function selectWritableScenarioCopy(page: Page) {
  await expect(page.getByTestId('duplicate-scenario-btn')).toBeVisible()
  await page.getByTestId('duplicate-scenario-btn').click()
  await expect(page.getByTestId('scenario-selector')).toContainText(/Copy/, { timeout: 10000 })
}

async function selectScenarioByExactName(page: Page, name: string) {
  await page.getByTestId('scenario-selector').getByRole('button').first().click()
  await page.getByRole('option', { name, exact: true }).click()
  await expect(page.getByTestId('scenario-selector')).toContainText(name, { timeout: 10000 })
}

async function createScenarioCopyFrom(page: Page, parentScenarioName: string, newScenarioName: string) {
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
}

test.describe('Calendar View', () => {
  // Same DB for all workers: drag tests mutate placements; avoid parallel runs against shared seed state
  test.describe.configure({ mode: 'serial' })

  test.beforeEach(async ({ page }) => {
    await page.goto('/calendar')
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })
    // Default scroll anchors ~1 month before today, which hides sprint 0; seeded "User Authentication" is at sprint 0
    await expect(page.getByTestId('calendar-scroll')).toBeVisible({ timeout: 15000 })
    await page.getByTestId('calendar-scroll').evaluate((el: HTMLElement) => {
      el.scrollLeft = 0
    })
  })

  test('calendar view loads', async ({ page }) => {
    await expect(page).toHaveURL(/\/calendar$/)
    // Calendar should show squad lanes or timeline
    await expect(page.locator('[data-testid="main-nav"]')).toBeVisible()
  })

  test('unplaced sidebar or squad lanes visible', async ({ page }) => {
    // With seeded data: "Unplaced Features" heading or squad names (Platform, Frontend, etc.)
    const unplaced = page.getByRole('heading', { name: 'Unplaced Features' })
    const squadLane = page.getByText('Platform', { exact: true })
    await expect(unplaced.or(squadLane).first()).toBeVisible({ timeout: 10000 })
  })

  test('zoom controls present', async ({ page }) => {
    await expect(page.getByRole('button', { name: 'Month' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Quarter' })).toBeVisible()
  })

  test('duplicate scenario button copies current scenario', async ({ page }) => {
    await expect(page.getByTestId('duplicate-scenario-btn')).toBeVisible()
    await page.getByTestId('duplicate-scenario-btn').click()
    await expect(page.getByTestId('scenario-selector')).toContainText('Baseline Copy')
  })

  test('clicking a placed feature does not open the feature detail modal on default (baseline) scenario', async ({
    page,
  }) => {
    await expect(page.getByTestId('scenario-selector')).toContainText('Baseline', { timeout: 10000 })
    await expect(page.getByTestId('squad-lane-Frontend')).toBeVisible({ timeout: 10000 })
    const frontendLane = page.getByTestId('squad-lane-Frontend')
    const card = frontendLane.locator('[data-testid="feature-card"]').filter({ hasText: 'User Authentication' }).first()
    await expect(card).toBeVisible()
    await card.click()
    await expect(page.getByTestId('feature-modal')).not.toBeVisible()
  })

  test('clicking a placed feature opens the feature detail modal', async ({ page }) => {
    await selectWritableScenarioCopy(page)
    await expect(page.getByTestId('squad-lane-Frontend')).toBeVisible({ timeout: 10000 })
    const frontendLane = page.getByTestId('squad-lane-Frontend')
    const card = frontendLane.locator('[data-testid="feature-card"]').filter({ hasText: 'User Authentication' }).first()
    await expect(card).toBeVisible()
    await card.click()
    const modal = page.getByTestId('feature-modal')
    await expect(modal).toBeVisible()
    await expect(modal.getByRole('textbox').first()).toHaveValue('User Authentication')
  })

  test('releases lane visible', async ({ page }) => {
    // Releases lane has "Releases" label and "Add release" button (avoid matching "Q1 Release" in dropdowns)
    await expect(page.getByRole('button', { name: 'Add release' })).toBeVisible({ timeout: 10000 })
  })

  test('release modal shows scenario sprint window on Aggressive', async ({ page }) => {
    const scenarios = (await (await page.request.get('/api/scenarios')).json()) as Array<{ id: string; name: string }>
    const aggressive = scenarios.find((scenario) => scenario.name === 'Aggressive')
    expect(aggressive, 'Aggressive scenario not found in seed').toBeTruthy()

    const releases = (await (
      await page.request.get(`/api/scenarios/${aggressive!.id}/calendar-releases`)
    ).json()) as Array<{ name: string; startSprint: number; endSprint: number }>
    const edelweiss = releases.find((release) => release.name === 'Edelweiss release')
    expect(edelweiss, 'Edelweiss release not found for Aggressive').toBeTruthy()
    expect(edelweiss!.startSprint).toBe(15)
    expect(edelweiss!.endSprint).toBe(19)

    await selectScenarioByExactName(page, 'Aggressive')
    const edelweissButton = page.getByRole('button', { name: 'Edelweiss release' })
    await edelweissButton.scrollIntoViewIfNeeded()
    await edelweissButton.click()

    await expect(page.getByRole('heading', { name: 'Edit Release' })).toBeVisible()
    await expect(page.getByText('Sprint window applies to this scenario only')).toBeVisible()

    const spinbuttons = page.getByRole('spinbutton')
    await expect(spinbuttons.nth(0)).toHaveValue(String(edelweiss!.startSprint))
    await expect(spinbuttons.nth(1)).toHaveValue(String(edelweiss!.endSprint))
  })

  test('pressing Escape during drag cancels and does not move the feature', async ({ page }) => {
    await selectWritableScenarioCopy(page)
    // Ensure squad lanes are visible (seeded data: User Authentication is on Frontend)
    await expect(page.getByTestId('squad-lane-Frontend')).toBeVisible({ timeout: 10000 })
    const frontendLane = page.getByTestId('squad-lane-Frontend')
    const card = frontendLane.locator('[data-testid="feature-card"]').filter({ hasText: 'User Authentication' }).first()
    await expect(card).toBeVisible()

    // Start drag with mouse, move slightly, then press Escape (cancel without dropping)
    const box = await card.boundingBox()
    expect(box).toBeTruthy()
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2)
    await page.mouse.down()
    await page.mouse.move(box!.x + 80, box!.y + 20)
    await page.keyboard.press('Escape')
    await page.mouse.up()

    // Card should still be in Frontend lane (not moved, no API call)
    await expect(frontendLane.locator('[data-testid="feature-card"]').filter({ hasText: 'User Authentication' })).toBeVisible()
  })

  test('drag feature to another squad lane moves it optimistically', async ({ page }) => {
    await selectWritableScenarioCopy(page)
    // Seeded: User Authentication is on Frontend at sprint 0. Drag to Backend sprint 0.
    await expect(page.getByTestId('squad-lane-Frontend')).toBeVisible({ timeout: 10000 })
    await expect(page.getByTestId('squad-lane-Backend')).toBeVisible()

    const frontendLane = page.getByTestId('squad-lane-Frontend')
    const backendLane = page.getByTestId('squad-lane-Backend')
    const card = frontendLane.locator('[data-testid="feature-card"]').filter({ hasText: 'User Authentication' }).first()
    await expect(card).toBeVisible()

    const dropTarget = page.getByTestId('drop-zone-Backend-0')
    await expect(dropTarget).toBeVisible()
    await page.getByTestId('calendar-scroll').evaluate((el: HTMLElement) => {
      el.scrollLeft = 0
    })
    await card.scrollIntoViewIfNeeded()
    await dropTarget.scrollIntoViewIfNeeded()

    // Manual pointer path: CalendarView uses PointerSensor with activationConstraint.distance: 8.
    // locator.dragTo() often never moves far enough to start a drag, or releases on the wrong row;
    // the live region can still announce a drop on the wrong droppable. Move >8px after mousedown,
    // then many steps into Backend sprint 0 (viewport coords after scroll).
    const patchPromise = page.waitForResponse(
      (res) =>
        res.request().method() === 'PATCH' && res.url().includes('/scenarios/') && res.url().includes('/placements'),
    )

    const cardBox = await card.boundingBox()
    const targetBox = await dropTarget.boundingBox()
    expect(cardBox).toBeTruthy()
    expect(targetBox).toBeTruthy()

    const startX = cardBox!.x + 10
    const startY = cardBox!.y + cardBox!.height / 2
    const endX = targetBox!.x + 12
    const endY = targetBox!.y + targetBox!.height / 2

    await page.mouse.move(startX, startY)
    await page.mouse.down()
    await page.mouse.move(startX + 12, startY) // activate drag (>8px from activation point)
    await page.mouse.move(endX, endY, { steps: 25 })
    await page.mouse.up()

    const patchRes = await patchPromise
    const patchBody = await patchRes.text()
    expect(patchRes.ok(), `PATCH placements failed: ${patchRes.status()} ${patchBody}`).toBeTruthy()

    // dnd-kit sets role="button" on the draggable; match that or data-testid for resilience
    await expect(backendLane.getByRole('button', { name: /User Authentication/ })).toBeVisible({ timeout: 15000 })
    await expect(frontendLane.getByRole('button', { name: /User Authentication/ })).toHaveCount(0)
  })

  test('cross-squad drag preserves costSprintsOverride from Aggressive copy', async ({ page }) => {
    const scenarioName = `E2E Aggressive Copy ${Date.now()}`
    await createScenarioCopyFrom(page, 'Aggressive', scenarioName)
    await page.reload()
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })
    await selectScenarioByExactName(page, scenarioName)

    await expect(page.getByTestId('squad-lane-Frontend')).toBeVisible({ timeout: 10000 })
    await expect(page.getByTestId('squad-lane-Backend')).toBeVisible()

    const frontendLane = page.getByTestId('squad-lane-Frontend')
    const backendLane = page.getByTestId('squad-lane-Backend')
    const card = page
      .getByTestId('squad-lane-Frontend')
      .locator('[data-testid="feature-card"]')
      .filter({ hasText: 'User Authentication' })
      .first()
    await expect(card).toBeVisible()

    const dropTarget = page.getByTestId('drop-zone-Backend-0')
    await expect(dropTarget).toBeVisible()
    await page.getByTestId('calendar-scroll').evaluate((el: HTMLElement) => {
      el.scrollLeft = 0
    })

    const patchPromise = page.waitForResponse(
      (res) =>
        res.request().method() === 'PATCH' && res.url().includes('/scenarios/') && res.url().includes('/placements'),
    )

    const cardBox = await card.boundingBox()
    const targetBox = await dropTarget.boundingBox()
    expect(cardBox).toBeTruthy()
    expect(targetBox).toBeTruthy()

    const startX = cardBox!.x + 10
    const startY = cardBox!.y + cardBox!.height / 2
    const endX = targetBox!.x + 12
    const endY = targetBox!.y + targetBox!.height / 2

    await page.mouse.move(startX, startY)
    await page.mouse.down()
    await page.mouse.move(startX + 12, startY)
    await page.mouse.move(endX, endY, { steps: 25 })
    await page.mouse.up()

    const patchRes = await patchPromise
    const patchBodyText = await patchRes.text()
    expect(patchRes.ok(), `PATCH placements failed: ${patchRes.status()} ${patchBodyText}`).toBeTruthy()

    const raw = patchRes.request().postData()
    expect(raw).toBeTruthy()
    const body = JSON.parse(raw!) as { placements?: Array<{ costSprintsOverride?: number | null }> }
    expect(Array.isArray(body.placements)).toBeTruthy()
    const withOverrideFive = body.placements!.filter((p) => p.costSprintsOverride === 5)
    expect(withOverrideFive.length).toBe(1)

    await expect(backendLane.getByRole('button', { name: /User Authentication/ })).toBeVisible({ timeout: 15000 })
    await expect(frontendLane.getByRole('button', { name: /User Authentication/ })).toHaveCount(0)
  })
})

test.describe('Calendar timeline (headers, now cursor, default scroll)', () => {
  /** Wait for Layout to set default scenario and CalendarView to render the timeline. */
  async function waitForCalendarTimeline(page: Page) {
    await page.getByTestId('main-nav').waitFor({ state: 'visible', timeout: 10000 })
    await expect(page.getByTestId('calendar-scroll')).toBeVisible({ timeout: 15000 })
  }

  test('quarter headers include year in month zoom', async ({ page }) => {
    await page.goto('/calendar')
    await waitForCalendarTimeline(page)

    await expect(
      page.getByTestId('calendar-scroll').getByText(/\bQ[1-4] \d{4}\b/).first(),
    ).toBeVisible()
  })

  test('quarter headers include year in quarter zoom', async ({ page }) => {
    await page.goto('/calendar')
    await waitForCalendarTimeline(page)
    await page.getByRole('button', { name: 'Quarter' }).click()

    await expect(
      page.getByTestId('calendar-scroll').getByText(/\bQ[1-4] \d{4}\b/).first(),
    ).toBeVisible()
  })

  test('now cursor is visible', async ({ page }) => {
    await page.goto('/calendar')
    await waitForCalendarTimeline(page)

    await expect(page.getByTestId('calendar-now-label')).toBeVisible()
    await expect(page.getByTestId('calendar-now-cursor')).toBeVisible()
  })

  test('default horizontal scroll anchors to ~1 month before today (month zoom)', async ({ page }) => {
    const fixedNow = new Date('2025-06-15T12:00:00')
    await page.clock.install({ time: fixedNow })
    await page.goto('/calendar')
    await waitForCalendarTimeline(page)

    const expected = expectedDefaultScrollLeft(fixedNow)
    await expect.poll(async () => page.getByTestId('calendar-scroll').evaluate((el: HTMLElement) => el.scrollLeft)).toBe(
      expected,
    )
  })

  test('now cursor horizontal position matches current sprint (fixed clock)', async ({ page }) => {
    const fixedNow = new Date('2025-06-15T12:00:00')
    await page.clock.install({ time: fixedNow })
    await page.goto('/calendar')
    await waitForCalendarTimeline(page)

    const nowSprint = sprintIndexForDate(fixedNow, TOTAL_SPRINTS, fixedNow.getFullYear())
    const expectedLeftPx = nowSprint * SPRINT_WIDTH_MONTH + SPRINT_WIDTH_MONTH / 2

    await expect(page.getByTestId('calendar-now-label')).toHaveCSS('left', `${expectedLeftPx}px`)
    await expect(page.getByTestId('calendar-now-cursor')).toHaveCSS('left', `${expectedLeftPx}px`)
  })

  test('default scroll updates when switching to quarter zoom', async ({ page }) => {
    const fixedNow = new Date('2025-06-15T12:00:00')
    await page.clock.install({ time: fixedNow })
    await page.goto('/calendar')
    await waitForCalendarTimeline(page)

    const anchorSprint = sprintIndexForDate(subMonths(fixedNow, 1), TOTAL_SPRINTS, fixedNow.getFullYear())
    const quarterSprintWidth = 20

    await page.getByRole('button', { name: 'Quarter' }).click()
    // Quarter zoom makes the timeline narrow; a wide viewport caps scrollLeft below anchorSprint * width
    await expect
      .poll(async () =>
        page.getByTestId('calendar-scroll').evaluate(
          (el: HTMLElement, args: { anchorSprint: number; quarterSprintWidth: number }) => {
            const desired = args.anchorSprint * args.quarterSprintWidth
            const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth)
            return el.scrollLeft === Math.min(desired, maxScroll)
          },
          { anchorSprint, quarterSprintWidth },
        ),
      )
      .toBe(true)
  })

  test('milestone due date markers hidden until toggle is enabled', async ({ page }) => {
    await page.goto('/calendar')
    await waitForCalendarTimeline(page)

    await expect(page.getByTestId('calendar-toggle-milestone-due-dates')).not.toBeChecked()
    await expect(page.getByTestId('calendar-milestone-due-names-row')).not.toBeVisible()
    await expect(page.getByTestId('milestone-due-date-line')).toHaveCount(0)
  })

  test('milestone due date toggle shows seeded labels and vertical lines', async ({ page }) => {
    const referenceNow = new Date('2026-04-01T12:00:00.000Z')
    await page.clock.install({ time: referenceNow })
    await page.goto('/calendar')
    await waitForCalendarTimeline(page)

    await page.getByTestId('calendar-toggle-milestone-due-dates').check()
    await expect(page.getByTestId('calendar-milestone-due-names-row')).toBeVisible()
    await expect(page.getByText('User Management Launch', { exact: true })).toBeVisible()

    const expectedLeftPx = await dueDateMarkerCenterPx(
      page,
      '2026-04-08',
      SPRINT_WIDTH_MONTH,
      TOTAL_SPRINTS,
    )
    const userMgmtLabel = page.getByText('User Management Launch', { exact: true })
    await expect(userMgmtLabel).toHaveCSS('left', `${expectedLeftPx}px`)

    await expect(page.getByTestId('milestone-due-date-line').first()).toBeVisible()
    await expect(page.getByTestId('milestone-due-date-line').first()).toHaveCSS('left', `${expectedLeftPx}px`)
  })

  test('milestone due date toggle off hides markers again', async ({ page }) => {
    await page.goto('/calendar')
    await waitForCalendarTimeline(page)

    const toggle = page.getByTestId('calendar-toggle-milestone-due-dates')
    await toggle.check()
    await expect(page.getByTestId('calendar-milestone-due-names-row')).toBeVisible()
    await toggle.uncheck()
    await expect(page.getByTestId('calendar-milestone-due-names-row')).not.toBeVisible()
    await expect(page.getByTestId('milestone-due-date-line')).toHaveCount(0)
  })

  test('late-vs-due red highlight is fixed by Aggressive', async ({ page }) => {
    await page.goto('/calendar')
    await waitForCalendarTimeline(page)
    await page.getByTestId('calendar-scroll').evaluate((el: HTMLElement) => {
      el.scrollLeft = 0
    })

    // Ensure due-date data is present in UI context.
    await page.getByTestId('calendar-toggle-milestone-due-dates').check()

    await expect(page.getByTestId('scenario-selector')).toContainText('Baseline', { timeout: 10000 })

    const baselineRedFeatureTitles = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('[data-testid="feature-card"]')) as HTMLElement[]
      const redCards = cards.filter(
        (c) => c.querySelector('[data-signal-severity="critical"]') != null,
      )
      return [...new Set(redCards.map((c) => c.getAttribute('data-feature-title')).filter(Boolean))]
    })

    expect(
      baselineRedFeatureTitles.length,
      'Expected at least one red late-vs-due feature in the Baseline scenario seed data',
    ).toBeGreaterThan(0)

    await selectScenarioByExactName(page, 'Aggressive')
    await expect(page.getByTestId('scenario-selector')).toContainText('Aggressive', { timeout: 10000 })

    const aggressiveRedFeatureTitles = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('[data-testid="feature-card"]')) as HTMLElement[]
      const redCards = cards.filter(
        (c) => c.querySelector('[data-signal-severity="critical"]') != null,
      )
      return [...new Set(redCards.map((c) => c.getAttribute('data-feature-title')).filter(Boolean))]
    })

    const baselineSet = new Set(baselineRedFeatureTitles)
    const aggressiveSet = new Set(aggressiveRedFeatureTitles)
    const fixedTitles = Array.from(baselineSet).filter((t) => !aggressiveSet.has(t))

    expect(
      fixedTitles.length,
      `Expected at least one previously-red feature to become non-red after switching to Aggressive. Baseline red: ${Array.from(baselineSet).join(', ') || '(none)'}; Aggressive red: ${Array.from(
        aggressiveSet,
      ).join(', ') || '(none)'}`,
    ).toBeGreaterThan(0)
  })

  test('stabilization delivery shows yellow signal chrome on seeded feature only', async ({ page }) => {
    await page.goto('/calendar')
    await waitForCalendarTimeline(page)
    await expect(page.getByTestId('scenario-selector')).toContainText('Baseline', { timeout: 10000 })

    const yellowTitles = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('[data-testid="feature-card"]')) as HTMLElement[]
      return cards
        .filter((c) => c.querySelector('[data-signal-severity="warning"]') != null)
        .map((c) => c.getAttribute('data-feature-title'))
        .filter(Boolean)
    })

    expect(yellowTitles, 'Expected In-app Notifications with stabilization delivery highlight').toContain(
      'In-app Notifications',
    )
    expect(yellowTitles, 'Stabilization control should not show stabilization highlight').not.toContain(
      'Stabilization control',
    )
  })

  test('maintenance capacity warning on Capacity Tight scenario', async ({ page }) => {
    await page.goto('/calendar')
    await waitForCalendarTimeline(page)
    await selectScenarioByExactName(page, 'Capacity Tight')
    await expect(page.getByTestId('roadmap-signal-maintenance_capacity_shortfall')).toBeVisible()
  })
})
