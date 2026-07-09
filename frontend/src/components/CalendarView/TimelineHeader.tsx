import { useMemo } from 'react'
import { addMonths, format } from 'date-fns'
import { SPRINTS_PER_MONTH, SPRINTS_PER_QUARTER, timelineStartDate } from '@roadmap/shared'
import type { RoadmapSignal } from '@roadmap/shared'
import QuarterWarning, { roadmapSignalToWarning, type Warning } from './QuarterWarning'
import type { FeaturePlacement, Feature, Squad, Scenario } from '../../types'
import { effectiveFeatureCostSprints } from '../../utils/placementCost'
import {
  MILESTONE_LABEL_ROW_HEIGHT,
  milestoneDueDateLabel,
  milestoneDueDatesRowHeightPx,
  type MilestoneDueDateLayoutItem,
} from '../../utils/milestoneDueDateLayout'
import {
  NOW_MARKER_COLOR,
  sprintMarkerCenterX,
  TIMELINE_MARKER_PILL_CLASS,
} from '../../utils/timelineMarkerLayout'

interface TimelineHeaderProps {
  totalSprints: number
  sprintWidth: number
  zoomLevel: 'month' | 'quarter'
  placements?: (FeaturePlacement & { feature: Feature })[]
  squads?: Squad[]
  scenario?: Scenario | null
  onFixMaintenance?: (quarterIndex: number) => void
  isFixing?: boolean
  showMilestoneDueDates?: boolean
  milestoneDueDateLayout?: MilestoneDueDateLayoutItem[]
  milestoneDueDateRowCount?: number
  currentSprint?: number
  quarterSignals?: Map<number, RoadmapSignal[]>
}

export default function TimelineHeader({
  totalSprints,
  sprintWidth,
  zoomLevel,
  placements = [],
  squads = [],
  scenario,
  onFixMaintenance,
  isFixing,
  showMilestoneDueDates = false,
  milestoneDueDateLayout = [],
  milestoneDueDateRowCount = 0,
  currentSprint = 0,
  quarterSignals,
}: TimelineHeaderProps) {
  const startDate = timelineStartDate()

  const months = useMemo(() => {
    const result = []
    const totalMonths = Math.ceil(totalSprints / SPRINTS_PER_MONTH)

    for (let i = 0; i < totalMonths; i++) {
      const date = addMonths(startDate, i)
      result.push({
        label: format(date, 'MMM yyyy'),
        shortLabel: format(date, 'MMM'),
        quarter: Math.floor(i / 3) + 1,
        year: format(date, 'yyyy'),
        monthInQuarter: i % 3,
        width: sprintWidth * SPRINTS_PER_MONTH,
      })
    }
    return result
  }, [totalSprints, sprintWidth, startDate])

  const quarters = useMemo(() => {
    const result = []
    const numQuarters = Math.ceil(months.length / 3)

    for (let i = 0; i < numQuarters; i++) {
      const quarterNum = (i % 4) + 1
      const year = addMonths(startDate, i * 3).getFullYear()
      result.push({
        label: `Q${quarterNum} ${year}`,
        width: sprintWidth * SPRINTS_PER_QUARTER,
        index: i,
      })
    }
    return result
  }, [months.length, sprintWidth, startDate])

  // Calculate maintenance stats and warnings for each quarter
  const quarterStats = useMemo(() => {
    const requiredMaintenance = scenario?.maintenanceSprintsPerQuarter || 0
    const stats = new Map<number, { available: number; required: number; warnings: Warning[] }>()

    if (squads.length === 0) return stats

    const numQuarters = Math.ceil(months.length / 3)
    const totalSquadSprintsPerQuarter = SPRINTS_PER_QUARTER * squads.length

    for (let q = 0; q < numQuarters; q++) {
      const quarterStartSprint = q * SPRINTS_PER_QUARTER
      const quarterEndSprint = quarterStartSprint + SPRINTS_PER_QUARTER

      let usedSprintSlots = 0

      for (const placement of placements) {
        const featureStart = placement.startSprint
        const featureEnd =
          featureStart + effectiveFeatureCostSprints(placement.feature, placement)

        const overlapStart = Math.max(featureStart, quarterStartSprint)
        const overlapEnd = Math.min(featureEnd, quarterEndSprint)

        if (overlapEnd > overlapStart) {
          usedSprintSlots += overlapEnd - overlapStart
        }
      }

      const availableMaintenance = totalSquadSprintsPerQuarter - usedSprintSlots
      const warnings: Warning[] = []
      const signalList = quarterSignals?.get(q) ?? []

      if (signalList.length > 0) {
        for (const signal of signalList) {
          warnings.push(
            roadmapSignalToWarning(
              signal,
              onFixMaintenance ? () => onFixMaintenance(q) : undefined,
            ),
          )
        }
      } else if (requiredMaintenance > 0 && availableMaintenance < requiredMaintenance) {
        warnings.push({
          type: 'maintenance',
          message: `Only ${availableMaintenance}/${requiredMaintenance} maintenance sprints`,
          detail: `This quarter needs ${requiredMaintenance - availableMaintenance} more free sprint slots for maintenance.`,
          canFix: !!onFixMaintenance,
          onFix: onFixMaintenance ? () => onFixMaintenance(q) : undefined,
        })
      }

      stats.set(q, { available: availableMaintenance, required: requiredMaintenance, warnings })
    }

    return stats
  }, [placements, squads, scenario, months.length, onFixMaintenance, quarterSignals])

  const milestoneRowHeight = showMilestoneDueDates
    ? milestoneDueDatesRowHeightPx(milestoneDueDateRowCount)
    : 0
  const nowCenterX = sprintMarkerCenterX(currentSprint, sprintWidth)

  return (
    <div className="sticky top-0 z-20 bg-white border-b border-gray-200">
      {/* Quarter row (Now marker lives here) */}
      <div className="flex">
        <div className="w-[150px] flex-shrink-0 bg-gray-50 border-r border-gray-300 sticky left-0 z-30" />
        <div
          className="relative flex-shrink-0"
          style={{ width: totalSprints * sprintWidth }}
        >
          <div className="flex">
            {quarters.map((quarter, idx) => {
              const stats = quarterStats.get(quarter.index)
              const showStats = stats && stats.required > 0
              const hasWarning = stats && stats.warnings.length > 0

              return (
                <div
                  key={idx}
                  className={`flex-shrink-0 border-r border-gray-300 bg-gray-100 px-2 py-2 font-medium text-gray-700 flex items-center justify-between ${
                    zoomLevel === 'quarter' ? 'text-sm' : 'text-xs'
                  }`}
                  style={{ width: quarter.width }}
                >
                  <span>{quarter.label}</span>
                  {showStats && (
                    <span className="flex items-center gap-0.5">
                      <span
                        className={`text-xs ${hasWarning ? 'text-amber-600 font-semibold' : 'text-gray-500'}`}
                      >
                        {stats.available}/{stats.required}
                      </span>
                      {hasWarning && (
                        <QuarterWarning warnings={stats.warnings} isFixing={isFixing} />
                      )}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
          <div
            className={TIMELINE_MARKER_PILL_CLASS}
            style={{
              left: nowCenterX,
              top: '50%',
              transform: 'translate(-50%, -50%)',
              backgroundColor: NOW_MARKER_COLOR,
            }}
            data-testid="calendar-now-label"
            title="Current sprint"
          >
            Now
          </div>
        </div>
      </div>

      {/* Month row (only in month zoom) */}
      {zoomLevel === 'month' && (
        <div className="flex">
          <div className="w-[150px] flex-shrink-0 bg-white border-r border-gray-200 sticky left-0 z-30" />
          {months.map((month, idx) => (
            <div
              key={idx}
              className="flex-shrink-0 border-r border-gray-200 px-2 py-1 text-center text-xs text-gray-600"
              style={{ width: month.width }}
            >
              {month.shortLabel}
            </div>
          ))}
        </div>
      )}

      {showMilestoneDueDates && milestoneDueDateRowCount > 0 && (
        <div className="flex border-t border-gray-200 bg-white">
          <div className="w-[150px] flex-shrink-0 bg-white border-r border-gray-200 sticky left-0 z-30" />
          <div
            className="relative flex-shrink-0"
            style={{
              width: totalSprints * sprintWidth,
              height: milestoneRowHeight,
            }}
            data-testid="calendar-milestone-due-names-row"
          >
            {milestoneDueDateLayout.map((item) => (
              <div
                key={item.id}
                className={`${TIMELINE_MARKER_PILL_CLASS} max-w-[200px] truncate`}
                style={{
                  left: item.centerX,
                  top: item.row * MILESTONE_LABEL_ROW_HEIGHT + 4,
                  backgroundColor: item.project.color,
                }}
                title={`${milestoneDueDateLabel(item.project.name, item.milestone.name)} (${item.dueDate})`}
              >
                {milestoneDueDateLabel(item.project.name, item.milestone.name)}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
