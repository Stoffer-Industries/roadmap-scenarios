import { randomUUID } from 'crypto'
import { Router, Request, Response } from 'express'
import { PrismaClient } from '@prisma/client'
import { SPRINTS_PER_QUARTER } from '@roadmap/shared'
import { milestoneOverrideValueIsValid } from '../utils/placementMilestone.js'
import { getMergedCalendarReleasesForScenario } from '../utils/mergedCalendarReleases.js'
import { buildPromotionChangeRecords } from '../utils/scenarioPromotionChanges.js'
import { getScenarioFeatureMilestoneOverrideMap } from '../utils/scenarioFeatureMilestoneOverride.js'

const router = Router()

// Get all scenarios
router.get('/', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma

  try {
    const scenarios = await prisma.scenario.findMany({
      orderBy: { createdAt: 'asc' },
    })
    res.json(scenarios)
  } catch (error) {
    console.error('Error fetching scenarios:', error)
    res.status(500).json({ message: 'Failed to fetch scenarios' })
  }
})

// Calendar releases for a scenario (base release train + per-scenario window overrides)
router.get('/:id/calendar-releases', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    const scenario = await prisma.scenario.findUnique({ where: { id } })
    if (!scenario) {
      return res.status(404).json({ message: 'Scenario not found' })
    }

    const merged = await getMergedCalendarReleasesForScenario(prisma, id)
    res.json(merged)
  } catch (error) {
    console.error('Error fetching calendar releases:', error)
    res.status(500).json({ message: 'Failed to fetch calendar releases' })
  }
})

// Update per-scenario release windows (roadmap drag-resize)
router.patch('/:id/release-windows', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params
  const raw = req.body?.windows
  if (!Array.isArray(raw)) {
    return res.status(400).json({ message: 'windows must be an array' })
  }

  try {
    const scenario = await prisma.scenario.findUnique({ where: { id } })
    if (!scenario) {
      return res.status(404).json({ message: 'Scenario not found' })
    }
    if (scenario.isDefault) {
      return res.status(400).json({ message: 'Cannot edit release windows for the default scenario' })
    }

    const windows = raw as { releaseId: string; startSprint: number; endSprint: number }[]

    for (const w of windows) {
      if (!w.releaseId || typeof w.startSprint !== 'number' || typeof w.endSprint !== 'number') {
        return res.status(400).json({ message: 'Each window needs releaseId, startSprint, endSprint' })
      }
      if (w.endSprint <= w.startSprint) {
        return res.status(400).json({ message: 'endSprint must be greater than startSprint' })
      }
      if (w.startSprint < 0 || w.endSprint < 0) {
        return res.status(400).json({ message: 'Sprint indices must be non-negative' })
      }
    }

    await prisma.$transaction(
      windows.map(w =>
        prisma.scenarioRelease.upsert({
          where: {
            scenarioId_releaseId: { scenarioId: id, releaseId: w.releaseId },
          },
          create: {
            id: randomUUID(),
            scenarioId: id,
            releaseId: w.releaseId,
            startSprint: w.startSprint,
            endSprint: w.endSprint,
          },
          update: {
            startSprint: w.startSprint,
            endSprint: w.endSprint,
          },
        })
      )
    )

    const merged = await getMergedCalendarReleasesForScenario(prisma, id)
    res.json(merged)
  } catch (error) {
    console.error('Error updating release windows:', error)
    res.status(500).json({ message: 'Failed to update release windows' })
  }
})

// Get single scenario
router.get('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    const scenario = await prisma.scenario.findUnique({ where: { id } })
    if (!scenario) {
      return res.status(404).json({ message: 'Scenario not found' })
    }
    res.json(scenario)
  } catch (error) {
    console.error('Error fetching scenario:', error)
    res.status(500).json({ message: 'Failed to fetch scenario' })
  }
})

// Create scenario (with optional cloning from parent)
router.post('/', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { name, parentScenarioId } = req.body

  if (!name) {
    return res.status(400).json({ message: 'Name is required' })
  }

  try {
    const normalizedParentScenarioId =
      typeof parentScenarioId === 'string' && parentScenarioId.trim().length > 0
        ? parentScenarioId
        : null

    if (normalizedParentScenarioId) {
      const parentExists = await prisma.scenario.findUnique({
        where: { id: normalizedParentScenarioId },
        select: { id: true },
      })
      if (!parentExists) {
        return res.status(400).json({ message: 'Invalid parentScenarioId' })
      }
    }

    // Create and clone in a single transaction to avoid partial data on failure.
    const scenario = await prisma.$transaction(async (tx) => {
      const created = await tx.scenario.create({
        data: {
          name,
          parentScenarioId: normalizedParentScenarioId,
          isDefault: false,
        },
      })

      // If parent scenario provided, clone its placements and release windows
      if (normalizedParentScenarioId) {
        const [parentPlacements, parentScenarioReleases, parentFeatureMilestoneOverrides, parentStabilizationOverrides] = await Promise.all([
          tx.featurePlacement.findMany({
            where: { scenarioId: normalizedParentScenarioId },
          }),
          tx.scenarioRelease.findMany({
            where: { scenarioId: normalizedParentScenarioId },
          }),
          tx.scenarioFeatureMilestoneOverride.findMany({
            where: { scenarioId: normalizedParentScenarioId },
          }),
          tx.scenarioFeatureStabilizationOverride.findMany({
            where: { scenarioId: normalizedParentScenarioId },
          }),
        ])

        if (parentPlacements.length > 0) {
          await tx.featurePlacement.createMany({
            data: parentPlacements.map(p => ({
              scenarioId: created.id,
              featureId: p.featureId,
              squadId: p.squadId,
              startSprint: p.startSprint,
              displayOrder: p.displayOrder,
              costSprintsOverride: p.costSprintsOverride,
              milestoneIdOverride: p.milestoneIdOverride,
              allowStabilizationDelivery: p.allowStabilizationDelivery,
            })),
            // Defensive: parent data can be temporarily inconsistent in test/dev DBs.
            skipDuplicates: true,
          })
        }

        if (parentScenarioReleases.length > 0) {
          await tx.scenarioRelease.createMany({
            data: parentScenarioReleases.map(sr => ({
              id: randomUUID(),
              scenarioId: created.id,
              releaseId: sr.releaseId,
              startSprint: sr.startSprint,
              endSprint: sr.endSprint,
            })),
            skipDuplicates: true,
          })
        }

        if (parentFeatureMilestoneOverrides.length > 0) {
          await tx.scenarioFeatureMilestoneOverride.createMany({
            data: parentFeatureMilestoneOverrides.map(override => ({
              scenarioId: created.id,
              featureId: override.featureId,
              milestoneIdOverride: override.milestoneIdOverride,
            })),
            skipDuplicates: true,
          })
        }

        if (parentStabilizationOverrides.length > 0) {
          await tx.scenarioFeatureStabilizationOverride.createMany({
            data: parentStabilizationOverrides.map(override => ({
              scenarioId: created.id,
              featureId: override.featureId,
              allowStabilizationDelivery: override.allowStabilizationDelivery,
            })),
            skipDuplicates: true,
          })
        }
      }

      return created
    })

    res.status(201).json(scenario)
  } catch (error) {
    console.error('Error creating scenario:', error)
    const detail = error instanceof Error ? error.message : String(error)
    res.status(500).json({
      message: 'Failed to create scenario',
      detail: process.env.NODE_ENV === 'production' ? undefined : detail,
    })
  }
})

// Get scenario-specific feature milestone overrides
router.get('/:id/feature-milestone-overrides', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    const scenario = await prisma.scenario.findUnique({ where: { id } })
    if (!scenario) {
      return res.status(404).json({ message: 'Scenario not found' })
    }

    const overrides = await prisma.scenarioFeatureMilestoneOverride.findMany({
      where: { scenarioId: id },
      orderBy: { createdAt: 'asc' },
    })
    res.json(overrides)
  } catch (error) {
    console.error('Error fetching scenario feature milestone overrides:', error)
    res.status(500).json({ message: 'Failed to fetch scenario feature milestone overrides' })
  }
})

// Get scenario-specific stabilization overrides (unplaced branch features)
router.get('/:id/feature-stabilization-overrides', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    const scenario = await prisma.scenario.findUnique({ where: { id } })
    if (!scenario) {
      return res.status(404).json({ message: 'Scenario not found' })
    }

    const overrides = await prisma.scenarioFeatureStabilizationOverride.findMany({
      where: { scenarioId: id },
      orderBy: { createdAt: 'asc' },
    })
    res.json(overrides)
  } catch (error) {
    console.error('Error fetching scenario feature stabilization overrides:', error)
    res.status(500).json({ message: 'Failed to fetch scenario feature stabilization overrides' })
  }
})

// Promote a scenario to become the default (previous default becomes editable)
router.post('/:id/promote-to-default', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params
  const raw = req.body?.comments
  const comments = typeof raw === 'string' ? raw.trim() : ''

  try {
    const candidate = await prisma.scenario.findUnique({ where: { id } })
    if (!candidate) {
      return res.status(404).json({ message: 'Scenario not found' })
    }
    if (candidate.isDefault) {
      return res.status(400).json({ message: 'Scenario is already the default' })
    }

    const priorDefault = await prisma.scenario.findFirst({ where: { isDefault: true } })
    if (!priorDefault) {
      return res.status(400).json({ message: 'No existing default scenario to replace' })
    }
    if (priorDefault.id === id) {
      return res.status(400).json({ message: 'Invalid promotion state' })
    }

    const [
      currentPlacements,
      baselinePlacements,
      currentMergedReleases,
      baselineMergedReleases,
      currentFeatureMilestoneOverrides,
      baselineFeatureMilestoneOverrides,
    ] = await Promise.all([
      prisma.featurePlacement.findMany({
        where: { scenarioId: id },
        select: {
          featureId: true,
          startSprint: true,
          costSprintsOverride: true,
          milestoneIdOverride: true,
        },
      }),
      prisma.featurePlacement.findMany({
        where: { scenarioId: priorDefault.id },
        select: {
          featureId: true,
          startSprint: true,
          costSprintsOverride: true,
          milestoneIdOverride: true,
        },
      }),
      getMergedCalendarReleasesForScenario(prisma, id),
      getMergedCalendarReleasesForScenario(prisma, priorDefault.id),
      getScenarioFeatureMilestoneOverrideMap(prisma, id),
      getScenarioFeatureMilestoneOverrideMap(prisma, priorDefault.id),
    ])

    const featureIdSet = new Set<string>()
    currentPlacements.forEach(p => featureIdSet.add(p.featureId))
    baselinePlacements.forEach(p => featureIdSet.add(p.featureId))
    const featureIds = [...featureIdSet]

    const featureRows =
      featureIds.length === 0
        ? []
        : await prisma.feature.findMany({
            where: { id: { in: featureIds } },
            select: { id: true, title: true, costSprints: true, milestoneId: true },
          })

    const changeRecords = buildPromotionChangeRecords(
      featureRows,
      currentPlacements,
      baselinePlacements,
      currentMergedReleases,
      baselineMergedReleases,
      currentFeatureMilestoneOverrides,
      baselineFeatureMilestoneOverrides
    )
    const changesJson = JSON.stringify(changeRecords)

    await prisma.$transaction([
      prisma.scenario.update({
        where: { id: priorDefault.id },
        data: { isDefault: false },
      }),
      prisma.scenario.update({
        where: { id },
        data: { isDefault: true },
      }),
      prisma.scenarioPromotion.create({
        data: {
          newDefaultScenarioId: id,
          priorDefaultScenarioId: priorDefault.id,
          comments,
          changesJson,
        },
      }),
    ])

    const updated = await prisma.scenario.findUnique({ where: { id } })
    if (!updated) {
      return res.status(500).json({ message: 'Failed to load scenario after promotion' })
    }
    res.json(updated)
  } catch (error) {
    console.error('Error promoting scenario:', error)
    res.status(500).json({ message: 'Failed to promote scenario' })
  }
})

// Update scenario
router.patch('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params
  const { name, maintenanceSprintsPerQuarter, projectPriorities } = req.body

  try {
    const existing = await prisma.scenario.findUnique({ where: { id } })
    if (!existing) {
      return res.status(404).json({ message: 'Scenario not found' })
    }
    if (existing.isDefault) {
      return res.status(400).json({ message: 'Cannot edit the default scenario' })
    }

    const scenario = await prisma.scenario.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(maintenanceSprintsPerQuarter !== undefined && { maintenanceSprintsPerQuarter }),
        ...(projectPriorities !== undefined && { projectPriorities: JSON.stringify(projectPriorities) }),
      },
    })
    res.json(scenario)
  } catch (error) {
    console.error('Error updating scenario:', error)
    res.status(500).json({ message: 'Failed to update scenario' })
  }
})

// Delete scenario
router.delete('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    // Check if it's the default scenario
    const scenario = await prisma.scenario.findUnique({ where: { id } })
    if (scenario?.isDefault) {
      return res.status(400).json({ message: 'Cannot delete the default scenario' })
    }

    await prisma.$transaction([
      prisma.scenarioPromotion.deleteMany({
        where: {
          OR: [{ newDefaultScenarioId: id }, { priorDefaultScenarioId: id }],
        },
      }),
      prisma.scenario.delete({ where: { id } }),
    ])
    res.status(204).send()
  } catch (error) {
    console.error('Error deleting scenario:', error)
    res.status(500).json({ message: 'Failed to delete scenario' })
  }
})

// Get placements for a scenario
router.get('/:id/placements', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    const placements = await prisma.featurePlacement.findMany({
      where: { scenarioId: id },
      include: {
        feature: {
          include: {
            project: true,
            milestone: true,
          },
        },
        squad: true,
      },
      orderBy: [{ squadId: 'asc' }, { startSprint: 'asc' }],
    })
    res.json(placements)
  } catch (error) {
    console.error('Error fetching placements:', error)
    res.status(500).json({ message: 'Failed to fetch placements' })
  }
})

// Update placements for a scenario (batch update)
router.patch('/:id/placements', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params
  const { placements } = req.body

  if (!Array.isArray(placements)) {
    return res.status(400).json({ message: 'Placements must be an array' })
  }

  try {
    const scenario = await prisma.scenario.findUnique({ where: { id } })
    if (!scenario) {
      return res.status(404).json({ message: 'Scenario not found' })
    }
    if (scenario.isDefault) {
      return res.status(400).json({ message: 'Cannot edit placements for the default scenario' })
    }

    // Delete existing placements for this scenario
    const existingPlacements = await prisma.featurePlacement.findMany({
      where: { scenarioId: id },
      select: { featureId: true, allowStabilizationDelivery: true },
    })
    const stabilizationByFeatureId = new Map(
      existingPlacements.map((p) => [p.featureId, p.allowStabilizationDelivery]),
    )
    const unplacedStabilizationOverrides = await prisma.scenarioFeatureStabilizationOverride.findMany({
      where: { scenarioId: id },
      select: { featureId: true, allowStabilizationDelivery: true },
    })
    const unplacedStabilizationByFeatureId = new Map(
      unplacedStabilizationOverrides.map((o) => [o.featureId, o.allowStabilizationDelivery]),
    )

    type PlacementIn = {
      featureId: string
      squadId: string
      startSprint: number
      displayOrder: number
      costSprintsOverride?: number | null
      milestoneIdOverride?: string | null
      allowStabilizationDelivery?: boolean
    }
    const nextPlacements = placements as PlacementIn[]
    const nextFeatureIds = new Set(nextPlacements.map((p) => p.featureId))

    for (const p of nextPlacements) {
      if (p.costSprintsOverride != null && p.costSprintsOverride < 1) {
        return res.status(400).json({ message: 'costSprintsOverride must be at least 1 when set' })
      }
    }
    for (const p of nextPlacements) {
      const mo = p.milestoneIdOverride
      if (mo !== undefined && mo !== null && !(await milestoneOverrideValueIsValid(prisma, mo))) {
        return res.status(400).json({ message: 'Invalid milestoneIdOverride' })
      }
    }

    // Features leaving the calendar: transfer placement flag ↔ unplaced override so the
    // effective value survives (and stale overrides do not resurrect a cleared flag).
    const featuresBecomingUnplaced = existingPlacements.filter((p) => !nextFeatureIds.has(p.featureId))
    for (const prior of featuresBecomingUnplaced) {
      if (prior.allowStabilizationDelivery) {
        await prisma.scenarioFeatureStabilizationOverride.upsert({
          where: { scenarioId_featureId: { scenarioId: id, featureId: prior.featureId } },
          create: {
            scenarioId: id,
            featureId: prior.featureId,
            allowStabilizationDelivery: true,
          },
          update: { allowStabilizationDelivery: true },
        })
      } else {
        await prisma.scenarioFeatureStabilizationOverride.deleteMany({
          where: { scenarioId: id, featureId: prior.featureId },
        })
      }
    }

    await prisma.featurePlacement.deleteMany({
      where: { scenarioId: id },
    })

    if (nextPlacements.length > 0) {
      await prisma.featurePlacement.createMany({
        data: nextPlacements.map(p => {
          const priorPlacementStab = stabilizationByFeatureId.get(p.featureId)
          const unplacedOverrideStab = unplacedStabilizationByFeatureId.get(p.featureId)
          // Re-scheduling an existing placement: trust payload, else keep prior.
          // First-time schedule: preserve unplaced branch override even if client sends false.
          const allowStabilizationDelivery =
            priorPlacementStab !== undefined
              ? (p.allowStabilizationDelivery ?? priorPlacementStab)
              : p.allowStabilizationDelivery === true || unplacedOverrideStab === true

          return {
            scenarioId: id,
            featureId: p.featureId,
            squadId: p.squadId,
            startSprint: p.startSprint,
            displayOrder: p.displayOrder,
            costSprintsOverride:
              p.costSprintsOverride === undefined || p.costSprintsOverride === null ? null : p.costSprintsOverride,
            milestoneIdOverride:
              p.milestoneIdOverride === undefined || p.milestoneIdOverride === null ? null : p.milestoneIdOverride,
            allowStabilizationDelivery,
          }
        }),
      })
    }

    // Fetch and return updated placements
    const updatedPlacements = await prisma.featurePlacement.findMany({
      where: { scenarioId: id },
      include: {
        feature: {
          include: {
            project: true,
            milestone: true,
          },
        },
        squad: true,
      },
      orderBy: [{ squadId: 'asc' }, { startSprint: 'asc' }],
    })

    res.json(updatedPlacements)
  } catch (error) {
    console.error('Error updating placements:', error)
    res.status(500).json({ message: 'Failed to update placements' })
  }
})

// Auto-schedule features using bin packing algorithm
router.post('/:id/auto-schedule', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params
  const { projectPriorities, maintenanceSprintsPerQuarter = 0 } = req.body as { 
    projectPriorities: string[]
    maintenanceSprintsPerQuarter?: number 
  }

  console.log('Auto-schedule called for scenario:', id)
  console.log('Project priorities:', projectPriorities)
  console.log('Maintenance sprints per quarter (team total):', maintenanceSprintsPerQuarter)

  try {
    // Verify scenario exists
    const scenario = await prisma.scenario.findUnique({ where: { id } })
    if (!scenario) {
      console.log('Scenario not found:', id)
      return res.status(404).json({ message: 'Scenario not found' })
    }
    if (scenario.isDefault) {
      return res.status(400).json({ message: 'Cannot auto-schedule the default scenario' })
    }

    // Get all features and squads
    const [features, squads] = await Promise.all([
      prisma.feature.findMany({
        include: { project: true },
      }),
      prisma.squad.findMany({
        orderBy: { displayOrder: 'asc' },
      }),
    ])

    console.log('Found features:', features.length)
    console.log('Found squads:', squads.length)

    if (squads.length === 0) {
      return res.status(400).json({ message: 'No squads available for scheduling' })
    }

    // Distribute maintenance sprints across squads (team total, not per squad)
    // e.g., if maintenanceSprintsPerQuarter = 8 and 6 squads:
    //   - squads 0,1 get 2 maintenance sprints each (8/6 = 1 remainder 2)
    //   - squads 2,3,4,5 get 1 maintenance sprint each
    const maintenancePerSquad = Math.floor(maintenanceSprintsPerQuarter / squads.length)
    const extraMaintenanceSquads = maintenanceSprintsPerQuarter % squads.length
    
    const squadMaintenanceSprints = new Map<string, number>()
    squads.forEach((squad, index) => {
      let maintenance = maintenancePerSquad
      // Distribute extra sprints to first N squads
      if (index < extraMaintenanceSquads) {
        maintenance += 1
      }
      // Cap at max sprints per quarter minus 1 (need at least 1 sprint for work)
      maintenance = Math.min(maintenance, SPRINTS_PER_QUARTER - 1)
      squadMaintenanceSprints.set(squad.id, maintenance)
    })

    console.log('Maintenance distribution:', Object.fromEntries(squadMaintenanceSprints))

    // Helper to check if a sprint is maintenance for a specific squad
    const isMaintenanceSprintForSquad = (sprint: number, squadId: string): boolean => {
      const maintenance = squadMaintenanceSprints.get(squadId) || 0
      if (maintenance <= 0) return false
      const sprintInQuarter = sprint % SPRINTS_PER_QUARTER
      const maintenanceStart = SPRINTS_PER_QUARTER - maintenance
      return sprintInQuarter >= maintenanceStart
    }

    // Find next available sprint for a squad (skip maintenance sprints at start)
    const findNextAvailableStart = (currentStart: number, squadId: string): number => {
      let start = currentStart
      let iterations = 0
      
      // Skip past any maintenance sprints at the start position
      while (isMaintenanceSprintForSquad(start, squadId) && iterations < 100) {
        start++
        iterations++
      }
      
      return start
    }

    // Calculate the actual end sprint for a feature, accounting for maintenance during execution
    // Features effectively "pause" during maintenance, so a 4-sprint feature that spans a maintenance sprint
    // will actually end 1 sprint later
    const calculateActualEndSprint = (startSprint: number, costSprints: number, squadId: string): number => {
      let currentSprint = startSprint
      let workCompleted = 0
      let iterations = 0
      
      while (workCompleted < costSprints && iterations < 1000) {
        if (!isMaintenanceSprintForSquad(currentSprint, squadId)) {
          workCompleted++
        }
        if (workCompleted < costSprints) {
          currentSprint++
        }
        iterations++
      }
      
      return currentSprint + 1 // Return first sprint AFTER feature ends
    }

    // Group features by project
    const featuresByProject = new Map<string, typeof features>()
    const featuresWithoutProject: typeof features = []

    features.forEach(feature => {
      if (feature.projectId) {
        const existing = featuresByProject.get(feature.projectId) || []
        existing.push(feature)
        featuresByProject.set(feature.projectId, existing)
      } else {
        featuresWithoutProject.push(feature)
      }
    })

    // Sort features within each project by cost (largest first - First Fit Decreasing)
    featuresByProject.forEach((projectFeatures, projectId) => {
      projectFeatures.sort((a, b) => b.costSprints - a.costSprints)
    })
    featuresWithoutProject.sort((a, b) => b.costSprints - a.costSprints)

    // Track squad availability (next available sprint for each squad)
    const squadNextAvailable = new Map<string, number>()
    squads.forEach(squad => squadNextAvailable.set(squad.id, 0))

    // Placements to create
    const placements: { featureId: string; squadId: string; startSprint: number; displayOrder: number }[] = []
    let displayOrder = 0

    // First Fit Decreasing Bin Packing Algorithm with maintenance windows
    const placeFeature = (feature: typeof features[0]) => {
      // Find the squad with the earliest available slot (accounting for maintenance)
      let bestSquadId: string | null = null
      let earliestStart = Infinity

      squads.forEach(squad => {
        const nextAvailable = squadNextAvailable.get(squad.id) || 0
        // Find next valid start (skipping any maintenance sprints)
        const validStart = findNextAvailableStart(nextAvailable, squad.id)
        
        if (validStart < earliestStart) {
          earliestStart = validStart
          bestSquadId = squad.id
        }
      })

      if (bestSquadId) {
        placements.push({
          featureId: feature.id,
          squadId: bestSquadId,
          startSprint: earliestStart,
          displayOrder: displayOrder++,
        })
        // Update squad availability - account for maintenance during feature execution
        const nextFree = calculateActualEndSprint(earliestStart, feature.costSprints, bestSquadId)
        // Also skip any maintenance at the new position
        const nextAvailable = findNextAvailableStart(nextFree, bestSquadId)
        squadNextAvailable.set(bestSquadId, nextAvailable)
      }
    }

    // Process projects in priority order
    for (const projectId of projectPriorities) {
      const projectFeatures = featuresByProject.get(projectId) || []
      projectFeatures.forEach(placeFeature)
      featuresByProject.delete(projectId) // Mark as processed
    }

    // Process any remaining projects not in priorities
    featuresByProject.forEach((projectFeatures) => {
      projectFeatures.forEach(placeFeature)
    })

    // Process features without a project last
    featuresWithoutProject.forEach(placeFeature)

    console.log('Generated placements:', placements.length)

    // Save the settings to the scenario
    await prisma.scenario.update({
      where: { id },
      data: { 
        maintenanceSprintsPerQuarter,
        projectPriorities: JSON.stringify(projectPriorities || []),
      },
    })

    // Carry forward per-feature stabilization (placement, else unplaced override) across reschedule.
    const [existingAutoPlacements, existingAutoStabilizationOverrides] = await Promise.all([
      prisma.featurePlacement.findMany({
        where: { scenarioId: id },
        select: { featureId: true, allowStabilizationDelivery: true },
      }),
      prisma.scenarioFeatureStabilizationOverride.findMany({
        where: { scenarioId: id },
        select: { featureId: true, allowStabilizationDelivery: true },
      }),
    ])
    const priorStabByFeatureId = new Map(
      existingAutoPlacements.map((p) => [p.featureId, p.allowStabilizationDelivery]),
    )
    const unplacedStabByFeatureId = new Map(
      existingAutoStabilizationOverrides.map((o) => [o.featureId, o.allowStabilizationDelivery]),
    )
    const effectiveStabilizationForAutoSchedule = (featureId: string): boolean => {
      if (priorStabByFeatureId.has(featureId)) {
        return priorStabByFeatureId.get(featureId) === true
      }
      return unplacedStabByFeatureId.get(featureId) === true
    }

    // Clear existing placements and create new ones
    await prisma.featurePlacement.deleteMany({
      where: { scenarioId: id },
    })

    if (placements.length > 0) {
      await prisma.featurePlacement.createMany({
        data: placements.map(p => ({
          scenarioId: id,
          ...p,
          allowStabilizationDelivery: effectiveStabilizationForAutoSchedule(p.featureId),
        })),
      })
    }

    console.log('Auto-scheduling complete, placed:', placements.length)

    res.json({ 
      message: 'Auto-scheduling complete',
      placedCount: placements.length,
    })
  } catch (error) {
    console.error('Error auto-scheduling:', error)
    res.status(500).json({ message: 'Failed to auto-schedule features' })
  }
})

// Compare two scenarios
router.get('/:id/compare/:baseId', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id, baseId } = req.params

  try {
    // Get placements for both scenarios
    const [currentPlacements, basePlacements] = await Promise.all([
      prisma.featurePlacement.findMany({
        where: { scenarioId: id },
        include: { feature: { include: { project: true, milestone: true } } },
      }),
      prisma.featurePlacement.findMany({
        where: { scenarioId: baseId },
        include: { feature: { include: { project: true, milestone: true } } },
      }),
    ])

    // Build maps for comparison
    const currentMap = new Map(currentPlacements.map(p => [p.featureId, p]))
    const baseMap = new Map(basePlacements.map(p => [p.featureId, p]))

    // Get all unique feature IDs
    const allFeatureIds = new Set([...currentMap.keys(), ...baseMap.keys()])

    // Calculate deltas
    const deltas = Array.from(allFeatureIds).map(featureId => {
      const current = currentMap.get(featureId)
      const base = baseMap.get(featureId)

      const sprintDifference = (current?.startSprint ?? 0) - (base?.startSprint ?? 0)
      const squadChanged = current?.squadId !== base?.squadId

      let status: string
      if (!base && current) {
        status = 'added'
      } else if (base && !current) {
        status = 'removed'
      } else if (squadChanged) {
        status = 'reassigned'
      } else if (sprintDifference < 0) {
        status = 'earlier'
      } else if (sprintDifference > 0) {
        status = 'later'
      } else {
        status = 'same'
      }

      return {
        featureId,
        feature: (current?.feature || base?.feature)!,
        baseStartSprint: base?.startSprint ?? null,
        compareStartSprint: current?.startSprint ?? null,
        baseSquadId: base?.squadId ?? null,
        compareSquadId: current?.squadId ?? null,
        sprintDifference,
        squadChanged,
        status,
      }
    })

    res.json(deltas)
  } catch (error) {
    console.error('Error comparing scenarios:', error)
    res.status(500).json({ message: 'Failed to compare scenarios' })
  }
})

export default router
