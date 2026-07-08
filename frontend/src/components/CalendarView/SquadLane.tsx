import { useMemo, useState } from 'react'
import { useDroppable } from '@dnd-kit/core'
import { SPRINTS_PER_QUARTER } from '../../utils/featureQuarterDiff'
import type { Squad, FeaturePlacement, Feature } from '../../types'
import { effectiveFeatureCostSprints } from '../../utils/placementCost'
import type { MilestoneDueDateLayoutItem } from '../../utils/milestoneDueDateLayout'
import FeatureBlock from './FeatureBlock'
import MilestoneDueDateLineMarkers from './MilestoneDueDateLineMarkers'
import NowLineMarker from './NowLineMarker'

interface SquadLaneProps {
  squad: Squad
  placements: (FeaturePlacement & { feature: Feature })[]
  hiddenProjectIds?: Set<string>
  /** Placed features whose delivery release start is after the project+milestone due sprint. */
  lateDeliveryFeatureIds?: Set<string>
  totalSprints: number
  sprintWidth: number
  laneHeight: number
  zoomLevel: 'month' | 'quarter'
  activeFeature?: Feature | null
  isHovering?: boolean
  hoverSprintNumber?: number | null
  onOpenFeatureDetail?: (feature: Feature) => void
  dragDisabled?: boolean
  onResizePlacementCost?: (featureId: string, newCostSprints: number) => void
  /** Grab offset (sprints) for the active drag; aligns dashed preview with DragOverlay. */
  dragGrabOffsetSprints?: number
  /** Effective sprint width of the dragged feature (from scenario placement, not lane-local list). */
  previewDragCostSprints?: number
  onRegisterDragGrabOffset?: (offsetSprints: number) => void
  milestoneDueDateItems?: MilestoneDueDateLayoutItem[]
  nowCenterX?: number
  showNowCursorTestId?: boolean
}

export default function SquadLane({ 
  squad, 
  placements, 
  hiddenProjectIds = new Set<string>(),
  lateDeliveryFeatureIds,
  totalSprints, 
  sprintWidth, 
  laneHeight, 
  zoomLevel,
  activeFeature,
  isHovering,
  hoverSprintNumber,
  onOpenFeatureDetail,
  dragDisabled = false,
  onResizePlacementCost,
  dragGrabOffsetSprints = 0,
  previewDragCostSprints = 1,
  onRegisterDragGrabOffset,
  milestoneDueDateItems = [],
  nowCenterX,
  showNowCursorTestId = false,
}: SquadLaneProps) {
  // Calculate insertion line position (shows where feature will actually be inserted)
  const insertionInfo = useMemo(() => {
    if (!isHovering || hoverSprintNumber == null || !activeFeature) return null

    const maxStart = Math.max(0, totalSprints - previewDragCostSprints)
    const adjustedPreviewStart = Math.max(
      0,
      Math.min(maxStart, hoverSprintNumber - dragGrabOffsetSprints),
    )

    // Sort placements by start sprint (excluding the feature being dragged)
    const sortedPlacements = [...placements]
      .filter(p => p.feature.id !== activeFeature.id)
      .sort((a, b) => a.startSprint - b.startSprint)

    const result = {
      showLine: false,
      linePosition: 0,
      previewStart: adjustedPreviewStart,
    }

    // Check if hovering over an existing feature - if so, show insertion line
    for (const placement of sortedPlacements) {
      const cost = effectiveFeatureCostSprints(placement.feature, placement)
      const featureEnd = placement.startSprint + cost

      if (hoverSprintNumber >= placement.startSprint && hoverSprintNumber < featureEnd) {
        result.showLine = true
        result.linePosition = placement.startSprint
        break
      }
    }

    return result
  }, [
    isHovering,
    hoverSprintNumber,
    activeFeature,
    placements,
    totalSprints,
    previewDragCostSprints,
    dragGrabOffsetSprints,
  ])

  const [resizePreview, setResizePreview] = useState<{ featureId: string; cost: number } | null>(null)

  return (
    <div className="flex border-b border-gray-200" data-testid={`squad-lane-${squad.name}`}>
      {/* Squad label - sticky */}
      <div className="w-[150px] flex-shrink-0 px-4 py-2 bg-gray-50 border-r border-gray-200 flex items-center sticky left-0 z-20">
        <span className="font-medium text-gray-700 truncate">{squad.name}</span>
      </div>

      {/* Lane with drop zones */}
      <div className="relative flex-1" style={{ height: laneHeight }}>
        {/* Sprint drop zones */}
        {Array.from({ length: totalSprints }).map((_, sprintIdx) => (
          <SprintDropZone
            key={sprintIdx}
            squadId={squad.id}
            squadName={squad.name}
            sprintNumber={sprintIdx}
            sprintWidth={sprintWidth}
            laneHeight={laneHeight}
          />
        ))}

        <MilestoneDueDateLineMarkers items={milestoneDueDateItems} />
        {nowCenterX != null && (
          <NowLineMarker centerX={nowCenterX} withCursorTestId={showNowCursorTestId} />
        )}

        {/* Drop preview indicator - shows where feature will be placed */}
        {isHovering && activeFeature && insertionInfo && (
          <div
            className="absolute top-2 bottom-2 bg-primary-100 border-2 border-dashed border-primary-400 rounded-md pointer-events-none z-10 opacity-70"
            style={{
              left: (insertionInfo.previewStart ?? 0) * sprintWidth,
              width: previewDragCostSprints * sprintWidth - 4,
            }}
          />
        )}

        {/* Insertion line indicator - shows when inserting between features */}
        {isHovering && activeFeature && insertionInfo?.showLine && (
          <div
            className="absolute top-1 bottom-1 w-1 bg-primary-500 rounded-full pointer-events-none z-20"
            style={{
              left: insertionInfo.linePosition * sprintWidth - 2,
            }}
          >
            {/* Top arrow */}
            <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-b-4 border-transparent border-b-primary-500" />
            {/* Bottom arrow */}
            <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-primary-500" />
          </div>
        )}

        {/* Placed features */}
        {placements.map(placement => {
          const isProjectHidden =
            placement.feature.projectId != null && hiddenProjectIds.has(placement.feature.projectId)
          if (isProjectHidden) {
            return null
          }

          // Disable pointer events during drag so drop zones can be detected
          const isDraggingThis = activeFeature?.id === placement.feature.id
          const pointerEventsClass = activeFeature && !isDraggingThis ? 'pointer-events-none' : ''
          const baseCost = effectiveFeatureCostSprints(placement.feature, placement)
          const cost =
            resizePreview?.featureId === placement.featureId ? resizePreview.cost : baseCost

          return (
            <div
              key={placement.id}
              className={`absolute top-2 bottom-2 z-[5] ${pointerEventsClass}`}
              style={{
                left: placement.startSprint * sprintWidth,
                width: cost * sprintWidth - 4,
              }}
            >
              <FeatureBlock
                feature={placement.feature}
                placement={placement}
                zoomLevel={zoomLevel}
                lateVsMilestoneDue={
                  lateDeliveryFeatureIds?.has(String(placement.feature.id)) ?? false
                }
                isHiddenDragSource={Boolean(
                  activeFeature && String(activeFeature.id) === String(placement.feature.id),
                )}
                dragDisabled={dragDisabled}
                onOpenDetail={onOpenFeatureDetail}
                sprintWidth={sprintWidth}
                totalSprints={totalSprints}
                onResizeCostChange={
                  dragDisabled || !onResizePlacementCost
                    ? undefined
                    : next => onResizePlacementCost(placement.featureId, next)
                }
                onResizePreview={
                  dragDisabled || !onResizePlacementCost
                    ? undefined
                    : previewCost =>
                        setResizePreview(
                          previewCost != null
                            ? { featureId: placement.featureId, cost: previewCost }
                            : null
                        )
                }
                onRegisterDragGrabOffset={onRegisterDragGrabOffset}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

interface SprintDropZoneProps {
  squadId: string
  squadName: string
  sprintNumber: number
  sprintWidth: number
  laneHeight: number
}

function SprintDropZone({ squadId, squadName, sprintNumber, sprintWidth, laneHeight }: SprintDropZoneProps) {
  const { setNodeRef } = useDroppable({
    id: `squad-${squadId}-sprint-${sprintNumber}`,
  })

  // Alternate background color by quarter
  const quarterIndex = Math.floor(sprintNumber / SPRINTS_PER_QUARTER)
  const isOddQuarter = quarterIndex % 2 === 1

  return (
    <div
      ref={setNodeRef}
      data-testid={`drop-zone-${squadName}-${sprintNumber}`}
      className={`absolute top-0 bottom-0 border-r ${isOddQuarter ? 'bg-gray-100 border-white' : 'bg-white border-gray-200'}`}
      style={{
        left: sprintNumber * sprintWidth,
        width: sprintWidth,
        height: laneHeight,
      }}
    />
  )
}
