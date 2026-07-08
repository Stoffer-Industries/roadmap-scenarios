import type { PrismaClient } from '@prisma/client'
import {
  effectiveFeatureMilestoneId,
  PLACEMENT_NO_MILESTONE_SENTINEL,
} from '@roadmap/shared'

export { PLACEMENT_NO_MILESTONE_SENTINEL }

export const effectivePlacementMilestoneId = effectiveFeatureMilestoneId

export async function milestoneOverrideValueIsValid(
  prisma: PrismaClient,
  value: string | null
): Promise<boolean> {
  if (value === null || value === PLACEMENT_NO_MILESTONE_SENTINEL) return true
  const row = await prisma.milestone.findUnique({ where: { id: value }, select: { id: true } })
  return Boolean(row)
}
