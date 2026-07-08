import { Prisma } from '@prisma/client'

type TxClient = Prisma.TransactionClient

/**
 * Reflow placements in a squad so features are non-overlapping, preserving timeline intent
 * by keeping sorted start order and only pushing items to the right when needed.
 */
export async function reflowScenarioSquadPlacements(
  tx: TxClient,
  scenarioId: string,
  squadId: string
): Promise<void> {
  const squadPlacements = await tx.featurePlacement.findMany({
    where: { scenarioId, squadId },
    include: {
      feature: {
        select: { costSprints: true },
      },
    },
    orderBy: [{ startSprint: 'asc' }, { displayOrder: 'asc' }, { createdAt: 'asc' }],
  })

  let currentPosition = 0
  for (let i = 0; i < squadPlacements.length; i += 1) {
    const placement = squadPlacements[i]
    const effectiveCost = placement.costSprintsOverride ?? placement.feature.costSprints
    const nextStartSprint = Math.max(currentPosition, placement.startSprint)
    const nextDisplayOrder = i

    if (placement.startSprint !== nextStartSprint || placement.displayOrder !== nextDisplayOrder) {
      await tx.featurePlacement.update({
        where: { id: placement.id },
        data: {
          startSprint: nextStartSprint,
          displayOrder: nextDisplayOrder,
        },
      })
    }

    currentPosition = nextStartSprint + effectiveCost
  }
}
