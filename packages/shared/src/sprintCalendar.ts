/** Timeline layout: 2 sprints per calendar month column from Jan 1 of the anchor year. */
export const SPRINTS_PER_MONTH = 2

/** Duration of one sprint on the roadmap timeline (matches Calendar View scroll math). */
export const DAYS_PER_SPRINT = 14

/** Quarters on the timeline: 3 calendar months × 2 sprints/month. */
export const SPRINTS_PER_QUARTER = SPRINTS_PER_MONTH * 3

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const

/** Calendar year the timeline is anchored to (Jan 1 start). Defaults to the current year. */
export function timelineAnchorYear(referenceDate: Date = new Date()): number {
  return referenceDate.getFullYear()
}

/** Jan 1 00:00 local time for the timeline anchor year. */
export function timelineStartDate(anchorYear: number = timelineAnchorYear()): Date {
  return new Date(anchorYear, 0, 1)
}

/**
 * Sprint index for a calendar date on the roadmap timeline.
 * Clamped to [0, totalSprints - 1].
 */
export function sprintIndexForDate(
  date: Date,
  totalSprints: number,
  anchorYear: number = timelineAnchorYear()
): number {
  const timelineStart = timelineStartDate(anchorYear)
  const elapsedDays = (date.getTime() - timelineStart.getTime()) / (1000 * 60 * 60 * 24)
  const sprintIndex = Math.floor(elapsedDays / DAYS_PER_SPRINT)
  return Math.max(0, Math.min(totalSprints - 1, sprintIndex))
}

/** Zero-based calendar month index on the timeline for a sprint (0 = January). */
export function sprintMonthIndex(sprint: number): number {
  return Math.floor(sprint / SPRINTS_PER_MONTH)
}

/** True when the sprint is the first half of its calendar month column (even index). */
export function isEarlySprintHalf(sprint: number): boolean {
  return sprint % SPRINTS_PER_MONTH === 0
}

/** Year/month/day for a sprint boundary on the timeline (early → 1st, late → 15th). */
export function sprintDeployCalendarParts(
  sprint: number,
  anchorYear: number = timelineAnchorYear()
): { year: number; month: number; day: number } {
  const monthIndex = sprintMonthIndex(sprint)
  const year = anchorYear + Math.floor(monthIndex / 12)
  const month = monthIndex % 12
  const day = isEarlySprintHalf(sprint) ? 1 : 15
  return { year, month, day }
}

/**
 * Deploy date for a release window's exclusive end sprint (calendar bar right edge).
 * Even end sprint → 1st of month; odd → 15th (late half).
 */
export function sprintEndDeployDate(
  endSprint: number,
  anchorYear: number = timelineAnchorYear()
): Date {
  const { year, month, day } = sprintDeployCalendarParts(endSprint, anchorYear)
  return new Date(year, month, day)
}

/** Overview release header date, e.g. `15 Oct 26`. */
export function formatReleaseEndDate(
  endSprint: number,
  anchorYear: number = timelineAnchorYear(),
): string {
  const date = sprintEndDeployDate(endSprint, anchorYear)
  return formatCalendarDate(date)
}

/** Format a calendar date as `d MMM yy`, e.g. `31 Aug 26`. */
export function formatCalendarDate(date: Date): string {
  const month = MONTH_LABELS[date.getMonth()]
  const yy = String(date.getFullYear()).slice(-2)
  return `${date.getDate()} ${month} ${yy}`
}

/** Format ISO due date (`YYYY-MM-DD`) for display, e.g. `31 Aug 26`. */
export function formatCalendarDateYmd(isoYmd: string): string {
  const trimmed = isoYmd.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return isoYmd
  const date = new Date(`${trimmed}T12:00:00.000Z`)
  if (Number.isNaN(date.getTime())) return isoYmd
  const month = MONTH_LABELS[date.getUTCMonth()]
  if (!month) return isoYmd
  const yy = String(date.getUTCFullYear()).slice(-2)
  return `${date.getUTCDate()} ${month} ${yy}`
}

/** Human-readable sprint timing, e.g. `late Oct 2026` — used in ReleaseModal. */
export function formatSprintDeployLabel(
  sprint: number,
  anchorYear: number = timelineAnchorYear()
): string {
  const monthIndex = sprintMonthIndex(sprint)
  const year = anchorYear + Math.floor(monthIndex / 12)
  const month = MONTH_LABELS[monthIndex % 12]
  const half = isEarlySprintHalf(sprint) ? 'early' : 'late'
  return `${half} ${month} ${year}`
}
