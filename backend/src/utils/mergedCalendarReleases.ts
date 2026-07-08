import type { PrismaClient } from '@prisma/client'

/** Merged release train + per-scenario overrides (same payload as GET /scenarios/:id/calendar-releases). */
export async function getMergedCalendarReleasesForScenario(
  prisma: PrismaClient,
  scenarioId: string
) {
  const [releases, overrides] = await Promise.all([
    prisma.release.findMany({
      orderBy: { startSprint: 'asc' },
    }),
    prisma.scenarioRelease.findMany({
      where: { scenarioId },
    }),
  ])
  const overrideByReleaseId = new Map(overrides.map(o => [o.releaseId, o]))
  return releases.map(r => {
    const o = overrideByReleaseId.get(r.id)
    return {
      ...r,
      startSprint: o?.startSprint ?? r.startSprint,
      endSprint: o?.endSprint ?? r.endSprint,
      hasScenarioOverride: Boolean(o),
    }
  })
}
