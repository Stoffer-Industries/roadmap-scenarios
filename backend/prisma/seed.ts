import { PrismaClient } from '@prisma/client'
import { PLACEMENT_NO_MILESTONE_SENTINEL } from '@roadmap/shared'

const prisma = new PrismaClient()

const SEED_MILESTONES = [
  { name: 'Alpha', color: '#6366f1' },
  { name: 'Beta', color: '#10b981' },
  { name: 'Launch', color: '#f59e0b' },
  { name: 'Post-Launch', color: '#ef4444' },
] as const

const RELEASE_PALETTE = ['#059669', '#0284c7', '#7c3aed', '#d97706', '#dc2626', '#db2777']
const RELEASE_FLOWER_NAMES = [
  'Aster',
  'Bluebell',
  'Camellia',
  'Dahlia',
  'Edelweiss',
  'Freesia',
  'Gardenia',
  'Hyacinth',
  'Iris',
  'Jasmine',
  'Lavender',
  'Magnolia',
  'Narcissus',
  'Orchid',
] as const
const RELEASE_BLOCKS = 14 // starts 0, 4, …, 52 → ends at sprint 56
const SEED_OVERVIEW_ROWS = [
  { title: 'Release', milestoneNames: ['Launch'], color: '#f59e0b' },
  { title: 'Pre-release', milestoneNames: ['Alpha', 'Beta'], color: '#6366f1' },
  { title: 'Other', milestoneNames: ['Post-Launch', PLACEMENT_NO_MILESTONE_SENTINEL], color: '#6b7280' },
] as const

/** Documented roadmap signal fixtures for e2e (see docs/e2e-test-cases.md). */
const SEED_SIGNAL_FIXTURES = {
  lateVsDue: {
    baselineRed: 'Subscription Management',
    aggressiveFixed: 'Subscription Management',
  },
  stabilization: {
    active: 'In-app Notifications',
    control: 'Stabilization control',
  },
  maintenance: {
    scenario: 'Capacity Tight',
  },
} as const

function buildOverviewRowsData(
  milestoneNameToId: Map<string, string>,
): Array<{ title: string; milestoneIds: string; displayOrder: number; color: string }> {
  return SEED_OVERVIEW_ROWS.map((row, index) => {
    const milestoneIds = row.milestoneNames
      .map((name) =>
        name === PLACEMENT_NO_MILESTONE_SENTINEL ? PLACEMENT_NO_MILESTONE_SENTINEL : milestoneNameToId.get(name)
      )
      .filter((id): id is string => Boolean(id))

    return {
      title: row.title,
      milestoneIds: JSON.stringify(milestoneIds),
      displayOrder: index,
      color: row.color,
    }
  })
}

async function ensureMilestonesAndReleases() {
  const [milestoneCount, releaseCount] = await Promise.all([
    prisma.milestone.count(),
    prisma.release.count(),
  ])

  let backfilled = false

  if (milestoneCount === 0) {
    await prisma.milestone.createMany({ data: [...SEED_MILESTONES] })
    console.log(`Created ${SEED_MILESTONES.length} milestones (catalog was empty)`)
    backfilled = true
  }

  if (releaseCount === 0) {
    await prisma.release.createMany({
      data: Array.from({ length: RELEASE_BLOCKS }, (_, i) => {
        const startSprint = i * 4
        const name = `${RELEASE_FLOWER_NAMES[i] ?? `Flower ${i + 1}`} release`
        return {
          name,
          startSprint,
          endSprint: startSprint + 4,
          color: RELEASE_PALETTE[i % RELEASE_PALETTE.length],
        }
      }),
    })
    console.log(`Created ${RELEASE_BLOCKS} releases (catalog was empty)`)
    backfilled = true
  }

  if (!backfilled) {
    console.log('Milestones and releases already present; no catalog backfill needed.')
  }
}

/**
 * Per-project Launch milestone due dates (calendar markers).
 * Baseline Launch work: In-app Notifications completes ~sprint 9 (~early May 2026); Subscription Management ~sprint 16.
 * Edelweiss release (global) spans sprints 16–20 (~Aug–Oct 2026; train end ~1 Nov). We set one due before first Launch delivery, Payments at end of August (so Dahlia is the last train that meets it), and Analytics/Notifications after Edelweiss so that train still meets those dues.
 */
async function seedLaunchMilestoneProjectDueDates() {
  const launch = await prisma.milestone.findFirst({ where: { name: 'Launch' } })
  if (!launch) {
    console.log('Launch milestone not found; skipping Launch project due dates.')
    return
  }

  const projects = await prisma.project.findMany({ orderBy: { name: 'asc' } })
  if (projects.length === 0) {
    console.log('No projects; skipping Launch project due dates.')
    return
  }

  const dueByProjectName: Record<string, string> = {
    // Before baseline Launch feature completion (In-app ends ~sprint 9 → ~May 2026)
    'User Management': '2026-04-08',
    // After Edelweiss train end (~1 Nov 2026) so Edelweiss still meets the due date
    Analytics: '2026-11-15',
    Payments: '2026-08-31',
    Notifications: '2026-11-30',
  }

  for (const p of projects) {
    const ymd = dueByProjectName[p.name] ?? '2026-10-22'
    const dueDate = new Date(`${ymd}T12:00:00.000Z`)
    await prisma.projectMilestoneDueDate.upsert({
      where: {
        projectId_milestoneId: { projectId: p.id, milestoneId: launch.id },
      },
      create: { projectId: p.id, milestoneId: launch.id, dueDate },
      update: { dueDate },
    })
  }

  console.log(
    `Ensured Launch milestone due dates for ${projects.length} project(s) (User Management before Launch delivery; Payments end of Aug; others after Edelweiss window).`,
  )
}

async function ensureOverviewRows() {
  const overviewRowCount = await prisma.overviewRow.count()
  if (overviewRowCount > 0) {
    console.log('Overview rows already present; no backfill needed.')
    return
  }

  const milestones = await prisma.milestone.findMany({
    where: { name: { in: SEED_MILESTONES.map((m) => m.name) } },
    select: { id: true, name: true },
  })
  const milestoneNameToId = new Map<string, string>(milestones.map((m) => [m.name, m.id] as [string, string]))
  const overviewRowsData = buildOverviewRowsData(milestoneNameToId)

  await prisma.overviewRow.createMany({ data: overviewRowsData })
  console.log(`Created ${overviewRowsData.length} overview rows (catalog was empty)`)
}

/** Clear all app data so seed can run again (E2E Docker volume may persist between runs). */
async function resetDatabaseForE2ESeed() {
  console.log('E2E_SEED_FORCE: clearing existing data before seed...')
  // Order matters: ScenarioPromotion uses onDelete Restrict on Scenario; ScenarioRelease FKs to Scenario + Release
  await prisma.scenarioPromotion.deleteMany()
  await prisma.scenarioRelease.deleteMany()
  await prisma.scenarioFeatureMilestoneOverride.deleteMany()
  await prisma.scenarioFeatureStabilizationOverride.deleteMany()
  await prisma.featurePlacement.deleteMany()
  await prisma.release.deleteMany()
  await prisma.overviewRow.deleteMany()
  // Scenario self-reference: delete children before parents
  for (;;) {
    const { count } = await prisma.scenario.deleteMany({
      where: { parentScenarioId: { not: null } },
    })
    if (count === 0) break
  }
  await prisma.scenario.deleteMany()
  await prisma.feature.deleteMany()
  await prisma.project.deleteMany()
  await prisma.milestone.deleteMany()
  await prisma.squad.deleteMany()
  console.log('E2E_SEED_FORCE: database cleared.')
}

async function main() {
  const forceSeed =
    process.env.E2E_SEED_FORCE === '1' ||
    process.env.E2E_SEED_FORCE === 'true' ||
    process.env.SEED_FORCE === '1' ||
    process.env.SEED_FORCE === 'true'

  if (forceSeed) {
    await resetDatabaseForE2ESeed()
  }

  console.log('Checking database...')

  // Check if data already exists
  const [squadCount, projectCount, scenarioCount] = await Promise.all([
    prisma.squad.count(),
    prisma.project.count(),
    prisma.scenario.count(),
  ])

  if (squadCount > 0 || projectCount > 0 || scenarioCount > 0) {
    console.log('Database already has squads/projects/scenarios; skipping full seed.')
    console.log(`  - ${squadCount} squads`)
    console.log(`  - ${projectCount} projects`)
    console.log(`  - ${scenarioCount} scenarios`)
    console.log('Backfilling milestones/releases/overview rows only if those tables are empty.')
    await ensureMilestonesAndReleases()
    await ensureOverviewRows()
    await seedLaunchMilestoneProjectDueDates()
    console.log(
      'For a full wipe and reseed (squads, features, scenarios), run with E2E_SEED_FORCE=1 or SEED_FORCE=1.',
    )
    return
  }

  console.log('Database is empty, seeding...')

  // Create 6 squads
  const squadNames = [
    'Platform',
    'Frontend',
    'Backend',
    'Mobile',
    'Data',
    'Infrastructure',
  ]

  const squads = await Promise.all(
    squadNames.map((name, index) =>
      prisma.squad.create({
        data: {
          name,
          displayOrder: index,
        },
      })
    )
  )
  console.log(`Created ${squads.length} squads`)

  // Create sample projects
  const projectsData = [
    { name: 'User Management', color: '#3b82f6' },
    { name: 'Analytics', color: '#10b981' },
    { name: 'Payments', color: '#f59e0b' },
    { name: 'Notifications', color: '#8b5cf6' },
  ]

  const projects = await Promise.all(
    projectsData.map((data) =>
      prisma.project.create({ data })
    )
  )
  console.log(`Created ${projects.length} projects`)

  const milestones = await Promise.all(
    SEED_MILESTONES.map((data) => prisma.milestone.create({ data }))
  )
  console.log(`Created ${milestones.length} milestones`)
  const milestoneNameToId = new Map<string, string>(milestones.map((m) => [m.name, m.id] as [string, string]))

  /**
   * Release train: one window every 4 sprints from timeline sprint 0 (Jan 1 of the calendar year in the UI).
   * Through sprint 52 covers the sprint that contains Dec 31 when the anchor year is 2026 (into 2027).
   */
  await prisma.release.createMany({
    data: Array.from({ length: RELEASE_BLOCKS }, (_, i) => {
      const startSprint = i * 4
      const name = `${RELEASE_FLOWER_NAMES[i] ?? `Flower ${i + 1}`} release`
      return {
        name,
        startSprint,
        endSprint: startSprint + 4,
        color: RELEASE_PALETTE[i % RELEASE_PALETTE.length],
      }
    }),
  })
  console.log(`Created ${RELEASE_BLOCKS} releases (4-sprint cadence)`)

  const overviewRowsData = buildOverviewRowsData(milestoneNameToId)
  await prisma.overviewRow.createMany({ data: overviewRowsData })
  console.log(`Created ${overviewRowsData.length} overview rows`)

  await seedLaunchMilestoneProjectDueDates()

  // Create default scenario
  const defaultScenario = await prisma.scenario.create({
    data: {
      name: 'Baseline',
      isDefault: true,
    },
  })
  console.log('Created default scenario')

  // Create sample features (includes Post-Launch + uncategorized / no milestone for Overview "Other" row)
  const featuresData = [
    { title: 'User Authentication', projectId: projects[0].id, milestoneId: milestones[0].id, costSprints: 3 },
    { title: 'User Profile Management', projectId: projects[0].id, milestoneId: milestones[0].id, costSprints: 2 },
    { title: 'Role-based Access Control', projectId: projects[0].id, milestoneId: milestones[1].id, costSprints: 4 },
    { title: 'Dashboard Analytics', projectId: projects[1].id, milestoneId: milestones[0].id, costSprints: 3 },
    { title: 'Custom Reports', projectId: projects[1].id, milestoneId: milestones[1].id, costSprints: 5 },
    { title: 'Payment Integration', projectId: projects[2].id, milestoneId: milestones[1].id, costSprints: 4 },
    { title: 'Subscription Management', projectId: projects[2].id, milestoneId: milestones[2].id, costSprints: 3 },
    { title: 'Email Notifications', projectId: projects[3].id, milestoneId: milestones[0].id, costSprints: 2 },
    { title: 'Push Notifications', projectId: projects[3].id, milestoneId: milestones[1].id, costSprints: 3 },
    { title: 'In-app Notifications', projectId: projects[3].id, milestoneId: milestones[2].id, costSprints: 2 },
    { title: 'Stabilization control', projectId: projects[2].id, milestoneId: milestones[2].id, costSprints: 2 },
    { title: 'Advanced audit log', projectId: projects[1].id, milestoneId: milestones[3].id, costSprints: 3 },
    { title: 'Partner webhooks', projectId: projects[2].id, milestoneId: milestones[3].id, costSprints: 3 },
    { title: 'Spike: real-time sync', projectId: projects[0].id, milestoneId: null, costSprints: 2 },
    { title: 'Tech debt burn-down', projectId: projects[1].id, milestoneId: null, costSprints: 2 },
    // Created in the Aggressive branch scenario: baseline stays unscheduled/no milestone.
    { title: 'SMS Notifications', projectId: projects[3].id, milestoneId: null, costSprints: 2 },
    { title: 'Notification Templates', projectId: projects[3].id, milestoneId: null, costSprints: 2 },
    { title: 'Delivery Tracking', projectId: projects[3].id, milestoneId: null, costSprints: 2 },
    { title: 'Notification Preferences', projectId: projects[3].id, milestoneId: null, costSprints: 2 },
    { title: 'NewFeature', projectId: projects[0].id, milestoneId: null, costSprints: 2 },
  ]

  const features = await Promise.all(
    featuresData.map((data) =>
      prisma.feature.create({ data })
    )
  )
  console.log(`Created ${features.length} features`)

  // Create initial placements for the default scenario
  const placementsData = [
    { featureId: features[0].id, squadId: squads[1].id, startSprint: 0 },
    { featureId: features[1].id, squadId: squads[1].id, startSprint: 3 },
    { featureId: features[2].id, squadId: squads[2].id, startSprint: 5 },
    { featureId: features[3].id, squadId: squads[4].id, startSprint: 0 },
    { featureId: features[4].id, squadId: squads[4].id, startSprint: 3 },
    { featureId: features[5].id, squadId: squads[2].id, startSprint: 9 },
    { featureId: features[6].id, squadId: squads[2].id, startSprint: 13 },
    { featureId: features[7].id, squadId: squads[5].id, startSprint: 0 },
    { featureId: features[8].id, squadId: squads[3].id, startSprint: 4 },
    { featureId: features[9].id, squadId: squads[3].id, startSprint: 7 },
    { featureId: features[10].id, squadId: squads[4].id, startSprint: 16, allowStabilizationDelivery: true },
    { featureId: features[11].id, squadId: squads[2].id, startSprint: 17 },
    { featureId: features[12].id, squadId: squads[3].id, startSprint: 10 },
    { featureId: features[13].id, squadId: squads[0].id, startSprint: 20 },
    { featureId: features[14].id, squadId: squads[5].id, startSprint: 24 },
  ]

  await Promise.all(
    placementsData.map((data, index) =>
      prisma.featurePlacement.create({
        data: {
          scenarioId: defaultScenario.id,
          ...data,
          displayOrder: index,
        },
      })
    )
  )
  console.log(`Created ${placementsData.length} placements`)

  // Alternate scenario: earlier delivery than baseline (earlier starts + parallel work on Platform)
  const aggressiveScenario = await prisma.scenario.create({
    data: {
      name: 'Aggressive',
      parentScenarioId: defaultScenario.id,
      isDefault: false,
    },
  })
  const aggressivePlacementsData = [
    // Overrides vs global feature cost for List View / calendar E2E (red = longer, green = shorter)
    { featureId: features[0].id, squadId: squads[1].id, startSprint: 0, costSprintsOverride: 5 },
    { featureId: features[1].id, squadId: squads[0].id, startSprint: 0, costSprintsOverride: 1 },
    { featureId: features[2].id, squadId: squads[2].id, startSprint: 3 },
    { featureId: features[3].id, squadId: squads[4].id, startSprint: 0 },
    { featureId: features[4].id, squadId: squads[4].id, startSprint: 3 },
    { featureId: features[5].id, squadId: squads[2].id, startSprint: 7 },
    { featureId: features[6].id, squadId: squads[2].id, startSprint: 9 },
    { featureId: features[7].id, squadId: squads[5].id, startSprint: 0 },
    { featureId: features[8].id, squadId: squads[3].id, startSprint: 2 },
    { featureId: features[9].id, squadId: squads[3].id, startSprint: 5 },
    { featureId: features[10].id, squadId: squads[4].id, startSprint: 12 },
    { featureId: features[12].id, squadId: squads[3].id, startSprint: 8 },
    // Completes sprint 16 vs baseline 22: same calendar quarter mapping would hide a diff (both land in
    // the train starting 20). End 16 maps to the prior train so overview quarter badges show “earlier”.
    { featureId: features[13].id, squadId: squads[0].id, startSprint: 14 },
    { featureId: features[18].id, squadId: squads[3].id, startSprint: 12 },
    { featureId: features[19].id, squadId: squads[1].id, startSprint: 15 },
  ]
  await Promise.all(
    aggressivePlacementsData.map((data, index) =>
      prisma.featurePlacement.create({
        data: {
          scenarioId: aggressiveScenario.id,
          ...data,
          displayOrder: index,
        },
      })
    )
  )
  await prisma.scenarioFeatureMilestoneOverride.createMany({
    data: [
      { scenarioId: aggressiveScenario.id, featureId: features[0].id, milestoneIdOverride: milestones[1].id },
      { scenarioId: aggressiveScenario.id, featureId: features[15].id, milestoneIdOverride: milestones[0].id },
      { scenarioId: aggressiveScenario.id, featureId: features[16].id, milestoneIdOverride: milestones[0].id },
      { scenarioId: aggressiveScenario.id, featureId: features[17].id, milestoneIdOverride: milestones[0].id },
      { scenarioId: aggressiveScenario.id, featureId: features[18].id, milestoneIdOverride: milestones[1].id },
      { scenarioId: aggressiveScenario.id, featureId: features[19].id, milestoneIdOverride: milestones[1].id },
    ],
  })

  const edelweissRelease = await prisma.release.findFirst({
    where: { name: 'Edelweiss release' },
    select: { id: true },
  })
  if (edelweissRelease) {
    // One sprint earlier than global train (16–20) — only on Aggressive for overview/calendar comparison
    await prisma.scenarioRelease.create({
      data: {
        scenarioId: aggressiveScenario.id,
        releaseId: edelweissRelease.id,
        startSprint: 15,
        endSprint: 19,
      },
    })
  }

  console.log(`Created aggressive scenario with ${aggressivePlacementsData.length} placements`)

  // Maintenance capacity shortfall: same placements as baseline with high maintenance requirement.
  const capacityTightScenario = await prisma.scenario.create({
    data: {
      name: SEED_SIGNAL_FIXTURES.maintenance.scenario,
      parentScenarioId: defaultScenario.id,
      isDefault: false,
      maintenanceSprintsPerQuarter: 28,
    },
  })
  await Promise.all(
    placementsData.map((data, index) =>
      prisma.featurePlacement.create({
        data: {
          scenarioId: capacityTightScenario.id,
          ...data,
          displayOrder: index,
        },
      })
    )
  )
  console.log(`Created ${SEED_SIGNAL_FIXTURES.maintenance.scenario} scenario with maintenance warning fixtures`)

  console.log('Seeding completed!')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
