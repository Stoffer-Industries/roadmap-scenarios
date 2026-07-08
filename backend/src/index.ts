import express from 'express'
import cors from 'cors'
import { PrismaClient } from '@prisma/client'
import featuresRouter from './routes/features.js'
import projectsRouter from './routes/projects.js'
import milestonesRouter from './routes/milestones.js'
import squadsRouter from './routes/squads.js'
import scenariosRouter from './routes/scenarios.js'
import importRouter from './routes/import.js'
import releasesRouter from './routes/releases.js'
import overviewRowsRouter from './routes/overviewRows.js'

const prisma = new PrismaClient()
const app = express()
const PORT = process.env.PORT || 3001

console.log('Backend v4 with overview rows...')

app.use(cors())
app.use(express.json())

// Make prisma available to routes
app.locals.prisma = prisma

// Routes
app.use('/api/features', featuresRouter)
app.use('/api/projects', projectsRouter)
app.use('/api/milestones', milestonesRouter)
app.use('/api/squads', squadsRouter)
app.use('/api/scenarios', scenariosRouter)
app.use('/api/import', importRouter)
app.use('/api/releases', releasesRouter)
app.use('/api/overview-rows', overviewRowsRouter)

// Health check
app.get('/api/health', (_, res) => {
  res.json({ status: 'ok' })
})

// Error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err.stack)
  res.status(500).json({ message: err.message || 'Internal server error' })
})

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`)
})

// Graceful shutdown
process.on('SIGINT', async () => {
  await prisma.$disconnect()
  process.exit()
})
