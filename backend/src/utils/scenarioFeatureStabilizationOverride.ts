import type { Prisma, PrismaClient } from '@prisma/client'

type Db = PrismaClient | Prisma.TransactionClient

export async function getScenarioFeatureStabilizationOverrideMap(
  prisma: Db,
  scenarioId: string,
): Promise<Map<string, boolean>> {
  const rows = await prisma.scenarioFeatureStabilizationOverride.findMany({
    where: { scenarioId },
    select: { featureId: true, allowStabilizationDelivery: true },
  })
  return new Map(rows.map((row) => [row.featureId, row.allowStabilizationDelivery]))
}

export async function applyScenarioAllowStabilizationDelivery(
  prisma: Db,
  scenarioId: string,
  featureId: string,
  allowStabilizationDelivery: boolean,
  isDefaultScenario: boolean,
): Promise<void> {
  const placement = await prisma.featurePlacement.findUnique({
    where: { scenarioId_featureId: { scenarioId, featureId } },
    select: { id: true },
  })

  // Baseline placements are read-only for this flag (same as cost/milestone).
  if (isDefaultScenario) return

  if (placement) {
    await prisma.featurePlacement.update({
      where: { scenarioId_featureId: { scenarioId, featureId } },
      data: { allowStabilizationDelivery },
    })
    return
  }

  if (allowStabilizationDelivery) {
    await prisma.scenarioFeatureStabilizationOverride.upsert({
      where: { scenarioId_featureId: { scenarioId, featureId } },
      create: { scenarioId, featureId, allowStabilizationDelivery: true },
      update: { allowStabilizationDelivery: true },
    })
  } else {
    await prisma.scenarioFeatureStabilizationOverride.deleteMany({
      where: { scenarioId, featureId },
    })
  }
}
