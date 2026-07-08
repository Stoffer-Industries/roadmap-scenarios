import { addDays, startOfYear } from 'date-fns'
import type { Release } from '../types'

/**
 * Last calendar day in the release window `[startSprint, endSprint)` (14-day sprints from 1 Jan of `anchorDate`'s year).
 * Matches Quarterly Overview release end dates (`formatReleaseEndDate`).
 */
export function releaseTrainLastCalendarDay(endSprint: number, anchorDate: Date = new Date()): Date {
  return addDays(startOfYear(anchorDate), 14 * endSprint - 1)
}

/**
 * Which release train a completion sprint maps to — same boundary rule as
 * `computeMilestoneGroupsForRelease` (sprint must fall after the previous
 * release's start and on or before this release's start). Use a single feature's
 * end sprint, or the **latest** end sprint among a project+milestone group for
 * Overview-aligned bundling.
 */
export function findDeliveryReleaseForCompletionSprint(
  completionSprint: number,
  releases: Release[],
): Release | null {
  if (!Number.isFinite(completionSprint) || releases.length === 0) return null
  const sorted = [...releases].sort((a, b) => a.startSprint - b.startSprint)
  for (const release of sorted) {
    const previousRelease = sorted
      .filter(r => r.startSprint < release.startSprint)
      .sort((a, b) => b.startSprint - a.startSprint)[0]
    const previousReleaseStart = previousRelease?.startSprint ?? 0
    if (completionSprint <= release.startSprint && completionSprint > previousReleaseStart) {
      return release
    }
  }
  return null
}
