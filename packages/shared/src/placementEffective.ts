import { PLACEMENT_NO_MILESTONE_SENTINEL } from './constants.js'

export interface FeatureCostLike {
  costSprints: number
}

export interface PlacementCostLike {
  costSprintsOverride?: number | null
}

export interface FeatureMilestoneLike {
  milestoneId: string | null
}

export interface PlacementMilestoneLike {
  milestoneIdOverride?: string | null
}

export interface ScenarioFeatureMilestoneLike {
  milestoneIdOverride?: string | null
}

export interface PlacementStabilizationLike {
  allowStabilizationDelivery?: boolean
}

export interface ScenarioFeatureStabilizationLike {
  allowStabilizationDelivery?: boolean
}

/** Effective roadmap width (sprints) for a placed feature in a scenario. */
export function effectiveFeatureCostSprints(
  feature: FeatureCostLike,
  placement: PlacementCostLike | undefined
): number {
  if (placement?.costSprintsOverride != null) return placement.costSprintsOverride
  return feature.costSprints
}

/** Effective milestone id for a placed feature in a scenario (null = no milestone). */
export function effectiveFeatureMilestoneId(
  feature: FeatureMilestoneLike,
  placement: PlacementMilestoneLike | undefined,
  scenarioFeatureOverride?: ScenarioFeatureMilestoneLike | undefined
): string | null {
  const o = placement?.milestoneIdOverride
  if (o === PLACEMENT_NO_MILESTONE_SENTINEL) return null
  if (o != null && o !== '') return o
  const so = scenarioFeatureOverride?.milestoneIdOverride
  if (so === PLACEMENT_NO_MILESTONE_SENTINEL) return null
  if (so != null && so !== '') return so
  return feature.milestoneId ?? null
}

/** Persisted scenario-level milestone override value (null = inherit). */
export function scenarioFeatureMilestoneOverrideValue(
  nextMilestoneId: string | null,
  inheritedMilestoneId: string | null
): string | null {
  if (nextMilestoneId === inheritedMilestoneId) return null
  if (nextMilestoneId === null) return PLACEMENT_NO_MILESTONE_SENTINEL
  return nextMilestoneId
}

/** Per-scenario stabilization delivery flag (placement when placed, else branch override). */
export function effectiveAllowStabilizationDelivery(
  placement: PlacementStabilizationLike | undefined,
  scenarioStabilizationOverride?: ScenarioFeatureStabilizationLike | undefined,
): boolean {
  if (placement) return placement.allowStabilizationDelivery === true
  return scenarioStabilizationOverride?.allowStabilizationDelivery === true
}
