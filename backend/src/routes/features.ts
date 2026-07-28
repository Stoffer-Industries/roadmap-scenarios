import { Router, Request, Response } from 'express'
import { PrismaClient } from '@prisma/client'
import { effectiveFeatureMilestoneId } from '@roadmap/shared'
import { PLACEMENT_NO_MILESTONE_SENTINEL } from '../constants/placementMilestone.js'
import { milestoneOverrideValueIsValid } from '../utils/placementMilestone.js'
import { reflowScenarioSquadPlacements } from '../utils/reflowScenarioSquadPlacements.js'
import { scenarioFeatureMilestoneOverrideValue } from '../utils/scenarioFeatureMilestoneOverride.js'
import { applyScenarioAllowStabilizationDelivery } from '../utils/scenarioFeatureStabilizationOverride.js'

const router = Router()

// Get all features
router.get('/', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { projectId, milestoneId } = req.query

  try {
    const features = await prisma.feature.findMany({
      where: {
        ...(projectId && { projectId: projectId as string }),
        ...(milestoneId && { milestoneId: milestoneId as string }),
      },
      include: {
        project: true,
        milestone: true,
      },
      orderBy: { createdAt: 'desc' },
    })
    res.json(features)
  } catch (error) {
    console.error('Error fetching features:', error)
    res.status(500).json({ message: 'Failed to fetch features' })
  }
})

// Get single feature
router.get('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    const feature = await prisma.feature.findUnique({
      where: { id },
      include: {
        project: true,
        milestone: true,
      },
    })
    if (!feature) {
      return res.status(404).json({ message: 'Feature not found' })
    }
    res.json(feature)
  } catch (error) {
    console.error('Error fetching feature:', error)
    res.status(500).json({ message: 'Failed to fetch feature' })
  }
})

// Create feature
router.post('/', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { title, description, projectId, milestoneId, costSprints, allowStabilizationDelivery, scenarioId } = req.body

  if (!title) {
    return res.status(400).json({ message: 'Title is required' })
  }

  try {
    let scenarioMeta: { id: string; isDefault: boolean } | null = null
    if (typeof scenarioId === 'string' && scenarioId.length > 0) {
      scenarioMeta = await prisma.scenario.findUnique({
        where: { id: scenarioId },
        select: { id: true, isDefault: true },
      })
      if (!scenarioMeta) {
        return res.status(400).json({ message: 'Invalid scenarioId' })
      }
    }

    const normalizedMilestoneId: string | null = milestoneId || null
    if (scenarioMeta && !scenarioMeta.isDefault && !(await milestoneOverrideValueIsValid(prisma, normalizedMilestoneId))) {
      return res.status(400).json({ message: 'Invalid milestone id' })
    }

    const feature = await prisma.$transaction(async tx => {
      const created = await tx.feature.create({
        data: {
          title,
          description: description || null,
          projectId: projectId || null,
          // New features always start with an empty baseline milestone.
          milestoneId: null,
          costSprints: costSprints || 1,
        },
        include: {
          project: true,
          milestone: true,
        },
      })

      if (scenarioMeta && !scenarioMeta.isDefault && normalizedMilestoneId !== null) {
        await tx.scenarioFeatureMilestoneOverride.create({
          data: {
            scenarioId: scenarioMeta.id,
            featureId: created.id,
            milestoneIdOverride: normalizedMilestoneId,
          },
        })
      }

      if (
        scenarioMeta &&
        !scenarioMeta.isDefault &&
        allowStabilizationDelivery === true
      ) {
        await tx.scenarioFeatureStabilizationOverride.create({
          data: {
            scenarioId: scenarioMeta.id,
            featureId: created.id,
            allowStabilizationDelivery: true,
          },
        })
      }

      return created
    })
    res.status(201).json(feature)
  } catch (error) {
    console.error('Error creating feature:', error)
    res.status(500).json({ message: 'Failed to create feature' })
  }
})

// Update feature
router.patch('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params
  const { title, description, projectId, milestoneId, costSprints, allowStabilizationDelivery, scenarioId } = req.body

  try {
    let scenarioMeta: { id: string; isDefault: boolean } | null = null
    if (typeof scenarioId === 'string' && scenarioId.length > 0) {
      scenarioMeta = await prisma.scenario.findUnique({
        where: { id: scenarioId },
        select: { id: true, isDefault: true },
      })
      if (!scenarioMeta) {
        return res.status(400).json({ message: 'Invalid scenarioId' })
      }
    }

    const existingFeature = await prisma.feature.findUnique({
      where: { id },
      select: { id: true, costSprints: true, milestoneId: true },
    })
    if (!existingFeature) {
      return res.status(404).json({ message: 'Feature not found' })
    }

    const scenarioFeatureMilestoneOverride =
      scenarioMeta && !scenarioMeta.isDefault
        ? await prisma.scenarioFeatureMilestoneOverride.findUnique({
            where: { scenarioId_featureId: { scenarioId: scenarioMeta.id, featureId: id } },
            select: { milestoneIdOverride: true },
          })
        : null

    if (scenarioMeta?.isDefault) {
      const placementOnBaseline = await prisma.featurePlacement.findUnique({
        where: { scenarioId_featureId: { scenarioId: scenarioMeta.id, featureId: id } },
        select: { id: true },
      })
      if (placementOnBaseline) {
        if (costSprints !== undefined) {
          return res.status(400).json({
            message:
              'Roadmap cost for placed features on the baseline cannot be edited here. Switch to a branch scenario to change calendar width.',
          })
        }
        if (milestoneId !== undefined) {
          return res.status(400).json({
            message:
              'Milestone for placed features on the baseline cannot be edited here. Switch to a branch scenario to set a per-scenario milestone.',
          })
        }
        if (allowStabilizationDelivery !== undefined) {
          return res.status(400).json({
            message:
              'Stabilization delivery for placed features on the baseline cannot be edited here. Switch to a branch scenario to set a per-scenario flag.',
          })
        }
      }
    }

    const placementForScenario = scenarioMeta
      ? await prisma.featurePlacement.findUnique({
          where: { scenarioId_featureId: { scenarioId: scenarioMeta.id, featureId: id } },
          select: {
            id: true,
            costSprintsOverride: true,
            milestoneIdOverride: true,
            squadId: true,
          },
        })
      : null

    if (allowStabilizationDelivery !== undefined && !scenarioMeta) {
      return res.status(400).json({
        message: 'scenarioId is required to update allowStabilizationDelivery',
      })
    }

    const wantsScenarioPlacementFields =
      Boolean(placementForScenario) &&
      scenarioMeta &&
      !scenarioMeta.isDefault &&
      (costSprints !== undefined || milestoneId !== undefined)

    if (wantsScenarioPlacementFields && placementForScenario && scenarioMeta) {
      let nextCostOverride = placementForScenario.costSprintsOverride
      if (costSprints !== undefined) {
        nextCostOverride = costSprints === existingFeature.costSprints ? null : costSprints
      }

      let nextMilestoneOverride: string | null = placementForScenario.milestoneIdOverride
      if (milestoneId !== undefined) {
        const norm: string | null = milestoneId || null
        const branchDefault = effectiveFeatureMilestoneId(
          existingFeature,
          undefined,
          scenarioFeatureMilestoneOverride ?? undefined
        )
        if (norm === branchDefault) {
          nextMilestoneOverride = null
        } else if (norm === null && branchDefault !== null) {
          nextMilestoneOverride = PLACEMENT_NO_MILESTONE_SENTINEL
        } else {
          nextMilestoneOverride = norm
        }
      }

      if (milestoneId !== undefined && !(await milestoneOverrideValueIsValid(prisma, nextMilestoneOverride))) {
        return res.status(400).json({ message: 'Invalid milestone id' })
      }

      await prisma.$transaction(async tx => {
        await tx.feature.update({
          where: { id },
          data: {
            ...(title !== undefined && { title }),
            ...(description !== undefined && { description }),
            ...(projectId !== undefined && { projectId: projectId || null }),
          },
        })

        await tx.featurePlacement.update({
          where: { scenarioId_featureId: { scenarioId: scenarioMeta.id, featureId: id } },
          data: {
            ...(costSprints !== undefined && { costSprintsOverride: nextCostOverride }),
            ...(milestoneId !== undefined && { milestoneIdOverride: nextMilestoneOverride }),
            ...(allowStabilizationDelivery !== undefined && {
              allowStabilizationDelivery: allowStabilizationDelivery === true,
            }),
          },
        })

        if (costSprints !== undefined) {
          await reflowScenarioSquadPlacements(tx, scenarioMeta.id, placementForScenario.squadId)
        }
      })

      const feature = await prisma.feature.findUnique({
        where: { id },
        include: {
          project: true,
          milestone: true,
        },
      })
      return res.json(feature)
    }

    if (scenarioMeta && !scenarioMeta.isDefault && milestoneId !== undefined) {
      const norm: string | null = milestoneId || null
      if (!(await milestoneOverrideValueIsValid(prisma, norm))) {
        return res.status(400).json({ message: 'Invalid milestone id' })
      }
      const nextScenarioOverride = scenarioFeatureMilestoneOverrideValue(norm, existingFeature.milestoneId)

      await prisma.$transaction(async tx => {
        await tx.feature.update({
          where: { id },
          data: {
            ...(title !== undefined && { title }),
            ...(description !== undefined && { description }),
            ...(projectId !== undefined && { projectId: projectId || null }),
            ...(costSprints !== undefined && { costSprints }),
          },
        })

        if (nextScenarioOverride === null) {
          await tx.scenarioFeatureMilestoneOverride.deleteMany({
            where: { scenarioId: scenarioMeta.id, featureId: id },
          })
        } else {
          await tx.scenarioFeatureMilestoneOverride.upsert({
            where: { scenarioId_featureId: { scenarioId: scenarioMeta.id, featureId: id } },
            create: {
              scenarioId: scenarioMeta.id,
              featureId: id,
              milestoneIdOverride: nextScenarioOverride,
            },
            update: {
              milestoneIdOverride: nextScenarioOverride,
            },
          })
        }

        if (allowStabilizationDelivery !== undefined) {
          await applyScenarioAllowStabilizationDelivery(
            tx,
            scenarioMeta.id,
            id,
            allowStabilizationDelivery === true,
            scenarioMeta.isDefault,
          )
        }
      })

      const feature = await prisma.feature.findUnique({
        where: { id },
        include: {
          project: true,
          milestone: true,
        },
      })
      return res.json(feature)
    }

    // Branch scenarios only — baseline placed features are rejected above; baseline
    // unplaced features have no per-scenario stabilization override storage.
    if (allowStabilizationDelivery !== undefined && scenarioMeta && !scenarioMeta.isDefault) {
      await prisma.$transaction(async tx => {
        if (title !== undefined || description !== undefined || projectId !== undefined || costSprints !== undefined || milestoneId !== undefined) {
          await tx.feature.update({
            where: { id },
            data: {
              ...(title !== undefined && { title }),
              ...(description !== undefined && { description }),
              ...(projectId !== undefined && { projectId: projectId || null }),
              ...(costSprints !== undefined && { costSprints }),
              ...(milestoneId !== undefined && { milestoneId: milestoneId || null }),
            },
          })
        }

        await applyScenarioAllowStabilizationDelivery(
          tx,
          scenarioMeta.id,
          id,
          allowStabilizationDelivery === true,
          scenarioMeta.isDefault,
        )
      })

      const feature = await prisma.feature.findUnique({
        where: { id },
        include: {
          project: true,
          milestone: true,
        },
      })
      return res.json(feature)
    }

    // Default behavior (or unplaced feature): update global feature fields.
    const feature = await prisma.feature.update({
      where: { id },
      data: {
        ...(title !== undefined && { title }),
        ...(description !== undefined && { description }),
        ...(projectId !== undefined && { projectId: projectId || null }),
        ...(milestoneId !== undefined && { milestoneId: milestoneId || null }),
        ...(costSprints !== undefined && { costSprints }),
      },
      include: {
        project: true,
        milestone: true,
      },
    })
    res.json(feature)
  } catch (error) {
    console.error('Error updating feature:', error)
    res.status(500).json({ message: 'Failed to update feature' })
  }
})

// Delete feature
router.delete('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    await prisma.feature.delete({ where: { id } })
    res.status(204).send()
  } catch (error) {
    console.error('Error deleting feature:', error)
    res.status(500).json({ message: 'Failed to delete feature' })
  }
})

export default router
