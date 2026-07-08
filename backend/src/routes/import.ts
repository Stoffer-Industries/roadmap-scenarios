import { Router, Request, Response } from 'express'
import { PrismaClient } from '@prisma/client'

const router = Router()

interface ImportFeature {
  title: string
  description?: string
  project?: string
  milestone?: string
  costSprints?: number
}

// Import features from CSV data
router.post('/features', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { features } = req.body as { features: ImportFeature[] }

  if (!Array.isArray(features) || features.length === 0) {
    return res.status(400).json({ message: 'No features to import' })
  }

  const errors: string[] = []
  let successCount = 0

  // Cache for projects and milestones to avoid repeated lookups
  const projectCache = new Map<string, string>() // name -> id
  const milestoneCache = new Map<string, string>() // name -> id

  // Pre-fetch existing projects and milestones
  const existingProjects = await prisma.project.findMany()
  const existingMilestones = await prisma.milestone.findMany()

  existingProjects.forEach(p => projectCache.set(p.name.toLowerCase(), p.id))
  existingMilestones.forEach(m => milestoneCache.set(m.name.toLowerCase(), m.id))

  // Default colors for new projects/milestones
  const projectColors = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#ec4899', '#06b6d4', '#f97316']
  const milestoneColors = ['#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981']
  let projectColorIndex = existingProjects.length % projectColors.length
  let milestoneColorIndex = existingMilestones.length % milestoneColors.length

  for (let i = 0; i < features.length; i++) {
    const feature = features[i]
    const rowNum = i + 1

    try {
      // Validate title
      if (!feature.title || !feature.title.trim()) {
        errors.push(`Row ${rowNum}: Missing title`)
        continue
      }

      let projectId: string | null = null
      let milestoneId: string | null = null

      // Handle project
      if (feature.project && feature.project.trim()) {
        const projectName = feature.project.trim()
        const projectKey = projectName.toLowerCase()

        if (projectCache.has(projectKey)) {
          projectId = projectCache.get(projectKey)!
        } else {
          // Create new project
          const newProject = await prisma.project.create({
            data: {
              name: projectName,
              color: projectColors[projectColorIndex % projectColors.length],
            },
          })
          projectCache.set(projectKey, newProject.id)
          projectId = newProject.id
          projectColorIndex++
        }
      }

      // Handle milestone
      if (feature.milestone && feature.milestone.trim()) {
        const milestoneName = feature.milestone.trim()
        const milestoneKey = milestoneName.toLowerCase()

        if (milestoneCache.has(milestoneKey)) {
          milestoneId = milestoneCache.get(milestoneKey)!
        } else {
          // Create new milestone
          const newMilestone = await prisma.milestone.create({
            data: {
              name: milestoneName,
              color: milestoneColors[milestoneColorIndex % milestoneColors.length],
            },
          })
          milestoneCache.set(milestoneKey, newMilestone.id)
          milestoneId = newMilestone.id
          milestoneColorIndex++
        }
      }

      // Create feature
      await prisma.feature.create({
        data: {
          title: feature.title.trim(),
          description: feature.description?.trim() || null,
          projectId,
          milestoneId,
          costSprints: feature.costSprints && feature.costSprints > 0 ? feature.costSprints : 1,
        },
      })

      successCount++
    } catch (error) {
      console.error(`Error importing row ${rowNum}:`, error)
      errors.push(`Row ${rowNum}: Failed to import "${feature.title}"`)
    }
  }

  res.json({
    success: successCount,
    errors,
  })
})

export default router
