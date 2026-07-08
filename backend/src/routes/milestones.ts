import { Router, Request, Response } from 'express'
import { PrismaClient } from '@prisma/client'

const router = Router()

const dueDateInclude = {
  project: { select: { id: true, name: true, color: true } },
  milestone: { select: { id: true, name: true } },
} as const

function parseIsoDateOnly(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'string') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d)) return null
  const dt = new Date(Date.UTC(y, mo - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null
  return dt
}

function isoDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10)
}

function mapDueDateRow(r: {
  id: string
  projectId: string
  milestoneId: string
  dueDate: Date
  jiraUrl: string | null
  project: { id: string; name: string; color: string }
  milestone: { id: string; name: string }
}) {
  return {
    id: r.id,
    projectId: r.projectId,
    milestoneId: r.milestoneId,
    dueDate: isoDateOnly(r.dueDate),
    jiraUrl: r.jiraUrl,
    project: r.project,
    milestone: r.milestone,
  }
}

// Get all milestones
router.get('/', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma

  try {
    const milestones = await prisma.milestone.findMany({
      orderBy: { name: 'asc' },
    })
    res.json(milestones)
  } catch (error) {
    console.error('Error fetching milestones:', error)
    res.status(500).json({ message: 'Failed to fetch milestones' })
  }
})

// All project–milestone due dates (for calendar overlay); register before /:id
router.get('/due-dates/calendar', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma

  try {
    const rows = await prisma.projectMilestoneDueDate.findMany({
      include: dueDateInclude,
      orderBy: [{ dueDate: 'asc' }, { projectId: 'asc' }],
    })
    res.json(rows.map(mapDueDateRow))
  } catch (error) {
    console.error('Error fetching calendar milestone due dates:', error)
    res.status(500).json({ message: 'Failed to fetch milestone due dates' })
  }
})

// All due dates for Settings → Dates tab
router.get('/due-dates', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma

  try {
    const rows = await prisma.projectMilestoneDueDate.findMany({
      include: dueDateInclude,
      orderBy: [{ dueDate: 'asc' }, { project: { name: 'asc' } }, { milestone: { name: 'asc' } }],
    })
    res.json(rows.map(mapDueDateRow))
  } catch (error) {
    console.error('Error fetching milestone due dates:', error)
    res.status(500).json({ message: 'Failed to fetch milestone due dates' })
  }
})

type CreateDueDateBody = { projectId?: string; milestoneId?: string; dueDate?: string }

router.post('/due-dates', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const body = req.body as CreateDueDateBody
  const { projectId, milestoneId, dueDate } = body

  if (!projectId || !milestoneId || !dueDate) {
    return res.status(400).json({ message: 'projectId, milestoneId, and dueDate are required' })
  }

  const parsedDue = parseIsoDateOnly(dueDate)
  if (!parsedDue) {
    return res.status(400).json({ message: 'Invalid dueDate' })
  }

  try {
    const [project, milestone] = await Promise.all([
      prisma.project.findUnique({ where: { id: projectId } }),
      prisma.milestone.findUnique({ where: { id: milestoneId } }),
    ])
    if (!project) return res.status(400).json({ message: 'Unknown projectId' })
    if (!milestone) return res.status(400).json({ message: 'Unknown milestoneId' })

    const existing = await prisma.projectMilestoneDueDate.findUnique({
      where: { projectId_milestoneId: { projectId, milestoneId } },
    })
    if (existing) {
      return res.status(409).json({
        message: 'A due date already exists for this project and milestone',
      })
    }

    const row = await prisma.projectMilestoneDueDate.create({
      data: { projectId, milestoneId, dueDate: parsedDue },
      include: dueDateInclude,
    })
    res.status(201).json(mapDueDateRow(row))
  } catch (error) {
    console.error('Error creating milestone due date:', error)
    res.status(500).json({ message: 'Failed to create milestone due date' })
  }
})

type PatchDueDateBody = { dueDate?: string; jiraUrl?: string | null }

router.patch('/due-dates/:dueDateId', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { dueDateId } = req.params
  const body = req.body as PatchDueDateBody

  if (body.dueDate === undefined && body.jiraUrl === undefined) {
    return res.status(400).json({ message: 'No fields to update' })
  }

  try {
    const existing = await prisma.projectMilestoneDueDate.findUnique({
      where: { id: dueDateId },
    })
    if (!existing) {
      return res.status(404).json({ message: 'Due date not found' })
    }

    const data: { dueDate?: Date; jiraUrl?: string | null } = {}
    if (body.dueDate !== undefined) {
      const parsed = parseIsoDateOnly(body.dueDate)
      if (!parsed) {
        return res.status(400).json({ message: 'Invalid dueDate' })
      }
      data.dueDate = parsed
    }
    if (body.jiraUrl !== undefined) {
      if (body.jiraUrl !== null && typeof body.jiraUrl !== 'string') {
        return res.status(400).json({ message: 'jiraUrl must be a string or null' })
      }
      const trimmed = body.jiraUrl === null ? null : body.jiraUrl.trim()
      data.jiraUrl = trimmed === '' ? null : trimmed
    }

    const row = await prisma.projectMilestoneDueDate.update({
      where: { id: dueDateId },
      data,
      include: dueDateInclude,
    })
    res.json(mapDueDateRow(row))
  } catch (error) {
    console.error('Error updating milestone due date:', error)
    res.status(500).json({ message: 'Failed to update milestone due date' })
  }
})

router.delete('/due-dates/:dueDateId', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { dueDateId } = req.params

  try {
    const existing = await prisma.projectMilestoneDueDate.findUnique({
      where: { id: dueDateId },
    })
    if (!existing) {
      return res.status(404).json({ message: 'Due date not found' })
    }

    await prisma.projectMilestoneDueDate.delete({ where: { id: dueDateId } })
    res.status(204).send()
  } catch (error) {
    console.error('Error deleting milestone due date:', error)
    res.status(500).json({ message: 'Failed to delete milestone due date' })
  }
})

// Get single milestone
router.get('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    const milestone = await prisma.milestone.findUnique({ where: { id } })
    if (!milestone) {
      return res.status(404).json({ message: 'Milestone not found' })
    }
    res.json(milestone)
  } catch (error) {
    console.error('Error fetching milestone:', error)
    res.status(500).json({ message: 'Failed to fetch milestone' })
  }
})

// Create milestone
router.post('/', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { name } = req.body

  if (!name) {
    return res.status(400).json({ message: 'Name is required' })
  }

  try {
    const milestone = await prisma.milestone.create({
      data: {
        name,
        color: '#9ca3af',
      },
    })
    res.status(201).json(milestone)
  } catch (error) {
    console.error('Error creating milestone:', error)
    res.status(500).json({ message: 'Failed to create milestone' })
  }
})

// Update milestone
router.patch('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params
  const { name } = req.body

  try {
    const milestone = await prisma.milestone.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
      },
    })
    res.json(milestone)
  } catch (error) {
    console.error('Error updating milestone:', error)
    res.status(500).json({ message: 'Failed to update milestone' })
  }
})

// Delete milestone
router.delete('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    await prisma.milestone.delete({ where: { id } })
    res.status(204).send()
  } catch (error) {
    console.error('Error deleting milestone:', error)
    res.status(500).json({ message: 'Failed to delete milestone' })
  }
})

export default router
