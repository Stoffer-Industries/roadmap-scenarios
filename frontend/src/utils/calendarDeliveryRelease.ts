import type { Release } from '../types'
import {
  releaseTrainLastCalendarDay as sharedReleaseTrainLastCalendarDay,
  findDeliveryReleaseForCompletionSprint as sharedFindDeliveryReleaseForCompletionSprint,
  findDeliveryReleaseForFeatureCompletionSprint,
  timelineAnchorYear,
} from '@roadmap/shared'

/** @deprecated Prefer `@roadmap/shared` releaseTrainLastCalendarDay with anchor year. */
export function releaseTrainLastCalendarDay(endSprint: number, anchorDate: Date = new Date()): Date {
  return sharedReleaseTrainLastCalendarDay(endSprint, timelineAnchorYear(anchorDate))
}

export function findDeliveryReleaseForCompletionSprint(
  completionSprint: number,
  releases: Release[],
): Release | null {
  return sharedFindDeliveryReleaseForCompletionSprint(completionSprint, releases) as Release | null
}

export { findDeliveryReleaseForFeatureCompletionSprint }
