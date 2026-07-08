import { Router, Request, Response } from 'express'
import { PrismaClient } from '@prisma/client'

const router = Router()

// Get all squads
router.get('/', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma

  try {
    const squads = await prisma.squad.findMany({
      orderBy: { displayOrder: 'asc' },
    })
    res.json(squads)
  } catch (error) {
    console.error('Error fetching squads:', error)
    res.status(500).json({ message: 'Failed to fetch squads' })
  }
})

// Get single squad
router.get('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    const squad = await prisma.squad.findUnique({ where: { id } })
    if (!squad) {
      return res.status(404).json({ message: 'Squad not found' })
    }
    res.json(squad)
  } catch (error) {
    console.error('Error fetching squad:', error)
    res.status(500).json({ message: 'Failed to fetch squad' })
  }
})

// Create squad
router.post('/', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { name, displayOrder } = req.body

  if (!name) {
    return res.status(400).json({ message: 'Name is required' })
  }

  try {
    const squad = await prisma.squad.create({
      data: {
        name,
        displayOrder: displayOrder ?? 0,
      },
    })
    res.status(201).json(squad)
  } catch (error) {
    console.error('Error creating squad:', error)
    res.status(500).json({ message: 'Failed to create squad' })
  }
})

// Update squad
router.patch('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params
  const { name, displayOrder } = req.body

  try {
    const squad = await prisma.squad.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(displayOrder !== undefined && { displayOrder }),
      },
    })
    res.json(squad)
  } catch (error) {
    console.error('Error updating squad:', error)
    res.status(500).json({ message: 'Failed to update squad' })
  }
})

// Delete squad
router.delete('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    await prisma.squad.delete({ where: { id } })
    res.status(204).send()
  } catch (error) {
    console.error('Error deleting squad:', error)
    res.status(500).json({ message: 'Failed to delete squad' })
  }
})

export default router
