import type { PrismaClient } from '@prisma/client'
export { scenarioFeatureMilestoneOverrideValue } from '@roadmap/shared'

export type ScenarioFeatureMilestoneOverrideMap = Map<string, string>

export async function getScenarioFeatureMilestoneOverrideMap(
  prisma: PrismaClient,
  scenarioId: string,
  featureIds?: string[]
): Promise<ScenarioFeatureMilestoneOverrideMap> {
  const rows = await prisma.scenarioFeatureMilestoneOverride.findMany({
    where: {
      scenarioId,
      ...(featureIds && featureIds.length > 0 ? { featureId: { in: featureIds } } : {}),
    },
    select: {
      featureId: true,
      milestoneIdOverride: true,
    },
  })

  return new Map(rows.map(row => [row.featureId, row.milestoneIdOverride]))
}
