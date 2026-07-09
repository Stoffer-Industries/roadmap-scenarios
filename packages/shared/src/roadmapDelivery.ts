import { sprintEndDeployDate, timelineAnchorYear } from './sprintCalendar.js'
import {
  effectiveFeatureCostSprints,
  type FeatureCostLike,
  type PlacementCostLike,
} from './placementEffective.js'

export interface ReleaseWindowLike {
  id?: string
  name?: string
  startSprint: number
  endSprint: number
}

export interface FeatureDeliveryLike {
  allowStabilizationDelivery?: boolean
}

/** Last calendar day of a release train window (same as Overview release end date). */
export function releaseTrainLastCalendarDay(
  endSprint: number,
  anchorYear: number = timelineAnchorYear(),
): Date {
  return sprintEndDeployDate(endSprint, anchorYear)
}

/** Latest sprint by which a feature must finish to ship on this release. */
export function featureCompletionCutoffSprint(
  feature: FeatureDeliveryLike,
  release: ReleaseWindowLike,
): number {
  return feature.allowStabilizationDelivery ? release.endSprint : release.startSprint
}

/**
 * Which release train a completion sprint maps to — per-feature cutoff (stabilization-aware).
 * Sprint must fall after the previous release's start and on or before this release's cutoff.
 */
export function findDeliveryReleaseForFeatureCompletionSprint(
  feature: FeatureDeliveryLike,
  completionSprint: number,
  releases: ReleaseWindowLike[],
): ReleaseWindowLike | null {
  if (!Number.isFinite(completionSprint) || releases.length === 0) return null
  const sorted = [...releases].sort((a, b) => a.startSprint - b.startSprint)
  for (const release of sorted) {
    const previousRelease = sorted
      .filter((r) => r.startSprint < release.startSprint)
      .sort((a, b) => b.startSprint - a.startSprint)[0]
    const previousReleaseStart = previousRelease?.startSprint ?? 0
    const cutoff = featureCompletionCutoffSprint(feature, release)
    if (completionSprint <= cutoff && completionSprint > previousReleaseStart) {
      return release
    }
  }
  return null
}

/** Legacy bucket mapping (uses release.startSprint cutoff — prefer per-feature helper above). */
export function findDeliveryReleaseForCompletionSprint(
  completionSprint: number,
  releases: ReleaseWindowLike[],
): ReleaseWindowLike | null {
  return findDeliveryReleaseForFeatureCompletionSprint({}, completionSprint, releases)
}

export function featureCompletionEndSprint(
  feature: FeatureCostLike,
  placement: PlacementCostLike & { startSprint: number },
): number {
  return placement.startSprint + effectiveFeatureCostSprints(feature, placement)
}

/** Latest completion sprint among features; null if any feature lacks a placement. */
export function maxGroupCompletionEndSprint<T extends FeatureCostLike & { id: string }>(
  groupFeatures: T[],
  placementByFeatureId: Map<string, PlacementCostLike & { startSprint: number }>,
): number | null {
  if (groupFeatures.length === 0) return null
  let maxEnd = 0
  for (const f of groupFeatures) {
    const p = placementByFeatureId.get(f.id)
    if (!p) return null
    maxEnd = Math.max(maxEnd, featureCompletionEndSprint(f, p))
  }
  return maxEnd
}

/** True when completion lands in the stabilization window (after start, on or before end). */
export function isFeatureCompletingInStabilizationWindow(
  feature: FeatureDeliveryLike,
  completionSprint: number,
  release: ReleaseWindowLike,
): boolean {
  if (!feature.allowStabilizationDelivery) return false
  return completionSprint > release.startSprint && completionSprint <= release.endSprint
}

/**
 * Release train whose sprint window contains this completion (after previous train start, on or before end).
 * Used to evaluate feature-freeze misses even when completion is after the normal delivery cutoff.
 */
export function findReleaseTrainForCompletionSprint(
  completionSprint: number,
  releases: ReleaseWindowLike[],
): ReleaseWindowLike | null {
  if (!Number.isFinite(completionSprint) || releases.length === 0) return null
  const sorted = [...releases].sort((a, b) => a.startSprint - b.startSprint)
  for (const release of sorted) {
    const previousRelease = sorted
      .filter((r) => r.startSprint < release.startSprint)
      .sort((a, b) => b.startSprint - a.startSprint)[0]
    const previousStart = previousRelease?.startSprint ?? 0
    if (completionSprint > previousStart && completionSprint <= release.endSprint) {
      return release
    }
  }
  return null
}

/** True when completion is after release feature-freeze (startSprint) without allowed stabilization delivery. */
export function isFeatureMissingFeatureFreeze(
  feature: FeatureDeliveryLike,
  completionSprint: number,
  release: ReleaseWindowLike,
): boolean {
  if (completionSprint <= release.startSprint) return false
  if (isFeatureCompletingInStabilizationWindow(feature, completionSprint, release)) return false
  return true
}

/** Compare due date (ISO YYYY-MM-DD) to release train end at noon UTC. */
export function isReleaseTrainEndAfterDueDate(
  releaseEndSprint: number,
  dueDateYmd: string,
  anchorYear: number = timelineAnchorYear(),
): boolean {
  const trainEndMs = releaseTrainLastCalendarDay(releaseEndSprint, anchorYear).getTime()
  const dueMs = new Date(`${dueDateYmd}T12:00:00.000Z`).getTime()
  return trainEndMs > dueMs
}

/**
 * Latest release whose train end date still meets the milestone due date
 * (train end is not strictly after the due date). This is the release whose
 * feature freeze a feature must make to stay on schedule for that due date.
 */
export function findLatestReleaseMeetingDueDate(
  dueDateYmd: string,
  releases: ReleaseWindowLike[],
  anchorYear: number = timelineAnchorYear(),
): ReleaseWindowLike | null {
  if (!dueDateYmd || releases.length === 0) return null
  const sorted = [...releases].sort((a, b) => a.startSprint - b.startSprint)
  let latest: ReleaseWindowLike | null = null
  for (const release of sorted) {
    if (isReleaseTrainEndAfterDueDate(release.endSprint, dueDateYmd, anchorYear)) continue
    latest = release
  }
  return latest
}
