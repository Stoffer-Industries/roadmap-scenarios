import { Router, Request, Response } from 'express'
import { PrismaClient } from '@prisma/client'

const router = Router()

// Get all overview rows
router.get('/', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  
  try {
    const rows = await prisma.overviewRow.findMany({
      orderBy: { displayOrder: 'asc' },
    })
    res.json(rows)
  } catch (error) {
    console.error('Error fetching overview rows:', error)
    res.status(500).json({ message: 'Failed to fetch overview rows' })
  }
})

// Get single overview row
router.get('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    const row = await prisma.overviewRow.findUnique({ where: { id } })
    if (!row) {
      return res.status(404).json({ message: 'Overview row not found' })
    }
    res.json(row)
  } catch (error) {
    console.error('Error fetching overview row:', error)
    res.status(500).json({ message: 'Failed to fetch overview row' })
  }
})

// Create overview row
router.post('/', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { title, milestoneIds = [], color = '#6366f1' } = req.body

  try {
    // Get max display order
    const maxOrder = await prisma.overviewRow.aggregate({
      _max: { displayOrder: true },
    })
    const displayOrder = (maxOrder._max.displayOrder ?? -1) + 1

    const row = await prisma.overviewRow.create({
      data: {
        title,
        milestoneIds: JSON.stringify(milestoneIds),
        displayOrder,
        color,
      },
    })
    res.status(201).json(row)
  } catch (error) {
    console.error('Error creating overview row:', error)
    res.status(500).json({ message: 'Failed to create overview row' })
  }
})

// Update overview row
router.patch('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params
  const { title, milestoneIds, displayOrder, color } = req.body

  try {
    const row = await prisma.overviewRow.update({
      where: { id },
      data: {
        ...(title !== undefined && { title }),
        ...(milestoneIds !== undefined && { milestoneIds: JSON.stringify(milestoneIds) }),
        ...(displayOrder !== undefined && { displayOrder }),
        ...(color !== undefined && { color }),
      },
    })
    res.json(row)
  } catch (error) {
    console.error('Error updating overview row:', error)
    res.status(500).json({ message: 'Failed to update overview row' })
  }
})

// Delete overview row
router.delete('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    await prisma.overviewRow.delete({ where: { id } })
    res.status(204).send()
  } catch (error) {
    console.error('Error deleting overview row:', error)
    res.status(500).json({ message: 'Failed to delete overview row' })
  }
})

// Reorder overview rows
router.post('/reorder', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { rowIds } = req.body as { rowIds: string[] }

  try {
    await Promise.all(
      rowIds.map((id, index) =>
        prisma.overviewRow.update({
          where: { id },
          data: { displayOrder: index },
        })
      )
    )
    
    const rows = await prisma.overviewRow.findMany({
      orderBy: { displayOrder: 'asc' },
    })
    res.json(rows)
  } catch (error) {
    console.error('Error reordering overview rows:', error)
    res.status(500).json({ message: 'Failed to reorder overview rows' })
  }
})

export default router
