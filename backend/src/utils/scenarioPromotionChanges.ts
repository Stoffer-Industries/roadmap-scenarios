import {
  buildScenarioApproveChanges,
  type ReleaseWindow,
  type ScenarioFeatureMilestoneLike,
} from '@roadmap/shared'

export type PromotionChangeRecord =
  | { kind: 'added'; featureId: string; title: string }
  | { kind: 'removed'; featureId: string; title: string }
  | { kind: 'quarter'; featureId: string; title: string; quarterDiff: number }
  | {
      kind: 'milestone'
      featureId: string
      title: string
      baselineMilestoneId: string | null
      candidateMilestoneId: string | null
    }

/**
 * Snapshot of placement deltas (candidate vs prior default) for audit storage.
 * Uses the same quarter mapping as the approve dialog / Quarterly Overview (`@roadmap/shared`).
 */
export function buildPromotionChangeRecords(
  features: { id: string; title: string; costSprints: number; milestoneId: string | null }[],
  currentPlacements: {
    featureId: string
    startSprint: number
    costSprintsOverride: number | null
    milestoneIdOverride: string | null
  }[],
  baselinePlacements: {
    featureId: string
    startSprint: number
    costSprintsOverride: number | null
    milestoneIdOverride: string | null
  }[],
  currentReleases: ReleaseWindow[] = [],
  baselineReleases: ReleaseWindow[] = [],
  currentFeatureMilestoneOverrides: Map<string, string> = new Map(),
  baselineFeatureMilestoneOverrides: Map<string, string> = new Map()
): PromotionChangeRecord[] {
  const wrapOverrideMap = (
    source: Map<string, string>
  ): Map<string, ScenarioFeatureMilestoneLike> =>
    new Map(
      [...source.entries()].map(([featureId, milestoneIdOverride]) => [
        featureId,
        { milestoneIdOverride },
      ])
    )

  return buildScenarioApproveChanges(
    features,
    new Map(currentPlacements.map((placement) => [placement.featureId, placement])),
    new Map(baselinePlacements.map((placement) => [placement.featureId, placement])),
    currentReleases,
    baselineReleases,
    undefined,
    wrapOverrideMap(currentFeatureMilestoneOverrides),
    wrapOverrideMap(baselineFeatureMilestoneOverrides)
  ).map((row) => {
    switch (row.kind) {
      case 'added':
        return { kind: 'added', featureId: row.feature.id, title: row.feature.title }
      case 'removed':
        return { kind: 'removed', featureId: row.feature.id, title: row.feature.title }
      case 'quarter':
        return {
          kind: 'quarter',
          featureId: row.feature.id,
          title: row.feature.title,
          quarterDiff: row.diff,
        }
      case 'milestone':
        return {
          kind: 'milestone',
          featureId: row.feature.id,
          title: row.feature.title,
          baselineMilestoneId: row.baselineMilestoneId,
          candidateMilestoneId: row.candidateMilestoneId,
        }
    }
  })
}
