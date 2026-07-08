import {
  effectiveFeatureCostSprints,
  effectiveFeatureMilestoneId,
  type FeatureCostLike,
  type FeatureMilestoneLike,
  type PlacementCostLike,
  type PlacementMilestoneLike,
} from './placementEffective.js'
import { SPRINTS_PER_QUARTER } from './sprintCalendar.js'

export { SPRINTS_PER_QUARTER } from './sprintCalendar.js'

export type ReleaseWindow = { startSprint: number; endSprint: number }

export type FeatureForScenarioDiff = FeatureCostLike &
  FeatureMilestoneLike & {
    id: string
    title: string
  }

export type PlacementForScenarioDiff = PlacementCostLike &
  PlacementMilestoneLike & {
    startSprint: number
  }

export type PlacementFeatureCarrier<F extends { id: string }> = {
  featureId: string
  feature?: F | null
}

/**
 * Merge the canonical feature list with any feature objects carried on scenario placements.
 * This keeps diff generation resilient when placement payloads are fresher than the feature list.
 */
export function mergeScenarioDiffFeatures<F extends { id: string }>(
  features: F[],
  ...placementLists: Array<Array<PlacementFeatureCarrier<F>>>
): F[] {
  const byId = new Map(features.map(feature => [feature.id, feature]))

  for (const placements of placementLists) {
    for (const placement of placements) {
      const feature = placement.feature
      if (feature && !byId.has(feature.id)) {
        byId.set(feature.id, feature)
      }
    }
  }

  return [...byId.values()]
}

/** Maps a completion sprint to an overview quarter index (1-based), using release windows when available. */
export function quarterByReleaseOrSprint(
  completionSprint: number,
  releases: ReleaseWindow[] | undefined,
  sprintsPerQuarter: number
): number {
  if (releases && releases.length > 0) {
    const sorted = [...releases].sort((a, b) => a.endSprint - b.endSprint)
    const matched = sorted.find(r => completionSprint <= r.endSprint)
    if (matched) {
      // Quarterly Overview groups releases by their start sprint quarter.
      return Math.floor(matched.startSprint / sprintsPerQuarter) + 1
    }
  }
  return Math.ceil(completionSprint / sprintsPerQuarter)
}

/**
 * Quarter index difference (current minus baseline) by end-sprint quarter.
 * Returns null if either placement is missing or quarters match.
 */
export function getFeatureQuarterDiff(
  feature: FeatureCostLike,
  currentPlacement: PlacementCostLike & { startSprint: number } | undefined,
  baselinePlacement: PlacementCostLike & { startSprint: number } | undefined,
  currentReleases: ReleaseWindow[] = [],
  baselineReleases: ReleaseWindow[] = [],
  sprintsPerQuarter: number = SPRINTS_PER_QUARTER
): number | null {
  if (!currentPlacement || !baselinePlacement) return null
  const currentEnd =
    currentPlacement.startSprint + effectiveFeatureCostSprints(feature, currentPlacement)
  const baselineEnd =
    baselinePlacement.startSprint + effectiveFeatureCostSprints(feature, baselinePlacement)
  const currentQuarter = quarterByReleaseOrSprint(currentEnd, currentReleases, sprintsPerQuarter)
  const baselineQuarter = quarterByReleaseOrSprint(baselineEnd, baselineReleases, sprintsPerQuarter)
  const diff = currentQuarter - baselineQuarter
  if (diff === 0) return null
  return diff
}

/** Quarter delta for a milestone group’s latest completion sprint vs baseline (same mapping as feature rows). */
export function getMilestoneGroupQuarterDiff(
  currentCompletionSprint: number,
  baselineCompletionSprint: number | null | undefined,
  currentReleases: ReleaseWindow[] = [],
  baselineReleases: ReleaseWindow[] = [],
  sprintsPerQuarter: number = SPRINTS_PER_QUARTER
): number | null {
  if (baselineCompletionSprint == null) return null
  const currentQuarter = quarterByReleaseOrSprint(
    currentCompletionSprint,
    currentReleases,
    sprintsPerQuarter
  )
  const baselineQuarter = quarterByReleaseOrSprint(
    baselineCompletionSprint,
    baselineReleases,
    sprintsPerQuarter
  )
  const diff = currentQuarter - baselineQuarter
  if (diff === 0) return null
  return diff
}

export type ScenarioApproveChange<F extends FeatureForScenarioDiff = FeatureForScenarioDiff> =
  | { kind: 'added'; feature: F }
  | { kind: 'removed'; feature: F }
  | { kind: 'quarter'; feature: F; diff: number }
  | {
      kind: 'milestone'
      feature: F
      baselineMilestoneId: string | null
      candidateMilestoneId: string | null
    }

export function buildScenarioApproveChanges<F extends FeatureForScenarioDiff>(
  features: F[],
  currentByFeatureId: Map<string, PlacementForScenarioDiff>,
  baselineByFeatureId: Map<string, PlacementForScenarioDiff>,
  currentReleases: ReleaseWindow[] = [],
  baselineReleases: ReleaseWindow[] = [],
  sprintsPerQuarter: number = SPRINTS_PER_QUARTER,
  currentFeatureMilestoneOverrides: Map<string, PlacementMilestoneLike> = new Map(),
  baselineFeatureMilestoneOverrides: Map<string, PlacementMilestoneLike> = new Map()
): ScenarioApproveChange<F>[] {
  const ids = new Set<string>()
  currentByFeatureId.forEach((_, id) => ids.add(id))
  baselineByFeatureId.forEach((_, id) => ids.add(id))
  const byId = new Map(features.map(f => [f.id, f]))
  const rows: ScenarioApproveChange<F>[] = []

  for (const featureId of ids) {
    const feature = byId.get(featureId)
    if (!feature) continue
    const cur = currentByFeatureId.get(featureId)
    const base = baselineByFeatureId.get(featureId)
    if (cur && !base) {
      rows.push({ kind: 'added', feature })
      continue
    }
    if (!cur && base) {
      rows.push({ kind: 'removed', feature })
      continue
    }
    if (cur && base) {
      const qd = getFeatureQuarterDiff(
        feature,
        cur,
        base,
        currentReleases,
        baselineReleases,
        sprintsPerQuarter
      )
      if (qd !== null) {
        rows.push({ kind: 'quarter', feature, diff: qd })
      }

      const effCur = effectiveFeatureMilestoneId(
        feature,
        cur,
        currentFeatureMilestoneOverrides.get(featureId)
      )
      const effBase = effectiveFeatureMilestoneId(
        feature,
        base,
        baselineFeatureMilestoneOverrides.get(featureId)
      )
      if (effCur !== effBase) {
        rows.push({
          kind: 'milestone',
          feature,
          baselineMilestoneId: effBase,
          candidateMilestoneId: effCur,
        })
      }
    }
  }

  rows.sort((a, b) => a.feature.title.localeCompare(b.feature.title))
  return rows
}
