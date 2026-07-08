import { Router, Request, Response } from 'express'
import { PrismaClient } from '@prisma/client'

const router = Router()

// Get all releases
router.get('/', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma

  try {
    const releases = await prisma.release.findMany({
      orderBy: { startSprint: 'asc' },
    })
    res.json(releases)
  } catch (error) {
    console.error('Error fetching releases:', error)
    res.status(500).json({ message: 'Failed to fetch releases' })
  }
})

// Get single release
router.get('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    const release = await prisma.release.findUnique({ where: { id } })
    if (!release) {
      return res.status(404).json({ message: 'Release not found' })
    }
    res.json(release)
  } catch (error) {
    console.error('Error fetching release:', error)
    res.status(500).json({ message: 'Failed to fetch release' })
  }
})

// Create release
router.post('/', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { name, startSprint, endSprint, color } = req.body

  if (!name) {
    return res.status(400).json({ message: 'Name is required' })
  }

  try {
    const release = await prisma.release.create({
      data: {
        name,
        startSprint: startSprint ?? 0,
        endSprint: endSprint ?? 4,
        color: color ?? '#10b981',
      },
    })
    res.status(201).json(release)
  } catch (error) {
    console.error('Error creating release:', error)
    res.status(500).json({ message: 'Failed to create release' })
  }
})

// Update release
router.patch('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params
  const { name, startSprint, endSprint, color } = req.body

  try {
    const release = await prisma.release.update({
      where: { id },
      data: {
        ...(name !== undefined && { name }),
        ...(startSprint !== undefined && { startSprint }),
        ...(endSprint !== undefined && { endSprint }),
        ...(color !== undefined && { color }),
      },
    })
    res.json(release)
  } catch (error) {
    console.error('Error updating release:', error)
    res.status(500).json({ message: 'Failed to update release' })
  }
})

// Delete release
router.delete('/:id', async (req: Request, res: Response) => {
  const prisma: PrismaClient = req.app.locals.prisma
  const { id } = req.params

  try {
    await prisma.release.delete({ where: { id } })
    res.status(204).send()
  } catch (error) {
    console.error('Error deleting release:', error)
    res.status(500).json({ message: 'Failed to delete release' })
  }
})

export default router
