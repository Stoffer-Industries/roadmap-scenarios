/** Horizontal center of a sprint column within the timeline (excludes the 150px label column). */
export function sprintMarkerCenterX(sprint: number, sprintWidth: number): number {
  return sprint * sprintWidth + sprintWidth / 2
}

export const TIMELINE_MARKER_PILL_CLASS =
  'absolute -translate-x-1/2 px-1.5 py-0.5 text-[10px] font-semibold text-white rounded pointer-events-none shadow-sm border border-white/20'

export const NOW_MARKER_COLOR = '#ef4444'
