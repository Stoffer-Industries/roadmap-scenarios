import { useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { useDraggable } from '@dnd-kit/core'
import clsx from 'clsx'
import { MilestoneChip, ProjectChip } from '../common/ProjectMilestoneChips'
import type { Feature, FeaturePlacement } from '../../types'
import { effectiveFeatureCostSprints } from '../../utils/placementCost'

// Mix a hex color with white to create a lighter, fully opaque version
function mixColorWithWhite(hex: string, whiteMix: number): string {
  // Parse hex color
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  
  // Mix with white (255, 255, 255)
  const newR = Math.round(r + (255 - r) * whiteMix)
  const newG = Math.round(g + (255 - g) * whiteMix)
  const newB = Math.round(b + (255 - b) * whiteMix)
  
  return `rgb(${newR}, ${newG}, ${newB})`
}

interface FeatureBlockProps {
  feature: Feature
  placement?: FeaturePlacement
  isUnplaced?: boolean
  /** In-layout draggable while it is the active drag: invisible so only DragOverlay shows (fixes double-ghost + scroll). */
  isHiddenDragSource?: boolean
  /** Rendered inside DragOverlay only: full-opacity preview that follows the pointer. */
  isDragOverlay?: boolean
  zoomLevel?: 'month' | 'quarter'
  /** When true, the default scenario is read-only — no drag. */
  dragDisabled?: boolean
  /** Opens the same feature detail modal as List View (click without starting a drag). */
  onOpenDetail?: (feature: Feature) => void
  /** Pixels per sprint (for edge drag resize). */
  sprintWidth?: number
  totalSprints?: number
  /** Non-default scenario: drag the right edge to change size for this scenario. */
  onResizeCostChange?: (newCostSprints: number) => void
  /** Live preview width while dragging the resize handle (parent layout). */
  onResizePreview?: (costSprints: number | null) => void
  /** Called on pointer down (capture) so parent can align drop preview with grab point on the real tile. */
  onRegisterDragGrabOffset?: (offsetSprints: number) => void
  /** Calendar: completion maps to a release train starting after the project+milestone due sprint. */
  lateVsMilestoneDue?: boolean
}

/** Abbreviate chips only when the whole meta row overflows (avoids flex-shrink false positives). */
function useAbbreviateChipMetaRow(
  deps: (string | number | undefined)[],
  options?: {
    containerRef?: RefObject<HTMLElement | null>
    rightReservedPx?: number
    disabled?: boolean
  },
) {
  const rowRef = useRef<HTMLDivElement>(null)
  const [abbreviateLevel, setAbbreviateLevel] = useState<0 | 1 | 2>(0)
  const rightReservedPx = options?.rightReservedPx ?? 0
  const disabled = options?.disabled ?? false

  useLayoutEffect(() => {
    // New row context (different chip content) starts from expanded state.
    setAbbreviateLevel(0)
  }, deps)

  useLayoutEffect(() => {
    const row = rowRef.current
    if (!row) return

    const update = () => {
      // Freeze current state while temporarily disabled (e.g. active resize drag).
      if (disabled) return

      const container = options?.containerRef?.current ?? row.parentElement
      const availableWidth = Math.max(0, (container?.clientWidth ?? row.clientWidth) - rightReservedPx)
      const requiredWidth = row.scrollWidth
      const overflow = requiredWidth > availableWidth + 1

      // One-way escalation to prevent flicker:
      // 0 = none abbreviated, 1 = milestone only, 2 = milestone + project.
      if (!overflow) return
      setAbbreviateLevel(current => (current < 2 ? ((current + 1) as 1 | 2) : current))
    }

    const ro = new ResizeObserver(update)
    ro.observe(row)
    update()
    return () => ro.disconnect()
  }, [...deps, rightReservedPx, disabled, options?.containerRef, abbreviateLevel])

  return { rowRef, abbreviateLevel }
}

function CalendarFeatureChipsRow({
  feature,
  projectColor,
  containerRef,
  rightReservedPx = 0,
  disableAbbreviation = false,
}: {
  feature: Feature
  projectColor: string
  containerRef?: RefObject<HTMLElement | null>
  rightReservedPx?: number
  disableAbbreviation?: boolean
}) {
  const { rowRef, abbreviateLevel } = useAbbreviateChipMetaRow([
    feature.project?.id,
    feature.project?.name,
    feature.milestone?.id,
    feature.milestone?.name,
  ], {
    containerRef,
    rightReservedPx,
    disabled: disableAbbreviation,
  })

  if (!feature.project && !feature.milestone) return null

  return (
    <div
      ref={rowRef}
      className="flex gap-1 flex-nowrap justify-start items-end min-w-0 mt-auto pt-0.5"
    >
      {feature.project && (
        <ProjectChip
          name={feature.project.name}
          color={projectColor}
          adaptiveCompact
          abbreviate={abbreviateLevel >= 2}
        />
      )}
      {feature.milestone && (
        <MilestoneChip
          name={feature.milestone.name}
          adaptiveCompact
          abbreviate={abbreviateLevel >= 1}
        />
      )}
    </div>
  )
}

function UnplacedFeatureMetaRow({
  feature,
  projectColor,
}: {
  feature: Feature
  projectColor: string
}) {
  const { rowRef, abbreviateLevel } = useAbbreviateChipMetaRow([
    feature.project?.id,
    feature.project?.name,
    feature.milestone?.id,
    feature.milestone?.name,
    feature.costSprints,
  ])

  return (
    <div ref={rowRef} className="flex items-center gap-2 flex-nowrap min-w-0 mt-auto">
      <span className="text-xs text-gray-500 shrink-0">
        {feature.costSprints} sprint{feature.costSprints > 1 ? 's' : ''}
      </span>
      {feature.project && (
        <ProjectChip
          name={feature.project.name}
          color={projectColor}
          adaptiveCompact
          abbreviate={abbreviateLevel >= 2}
        />
      )}
      {feature.milestone && (
        <MilestoneChip
          name={feature.milestone.name}
          adaptiveCompact
          abbreviate={abbreviateLevel >= 1}
        />
      )}
    </div>
  )
}

export default function FeatureBlock({
  feature,
  placement,
  isUnplaced,
  isHiddenDragSource = false,
  isDragOverlay = false,
  zoomLevel = 'month',
  dragDisabled = false,
  onOpenDetail,
  sprintWidth,
  totalSprints,
  onResizeCostChange,
  onResizePreview,
  onRegisterDragGrabOffset,
  lateVsMilestoneDue = false,
}: FeatureBlockProps) {
  const [resizeHandleActive, setResizeHandleActive] = useState(false)
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: feature.id,
    /** Overlay is visual-only; the source node stays the active draggable. */
    disabled: dragDisabled || isDragOverlay,
  })

  const handleOpenDetailClick = (e: React.MouseEvent) => {
    if (!onOpenDetail || isHiddenDragSource) return
    e.stopPropagation()
    onOpenDetail(feature)
  }

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
      }
    : undefined

  const projectColor = feature.project?.color || '#6b7280'
  const monthCardContentRef = useRef<HTMLDivElement>(null)
  const lateTitleSuffix =
    ' — Release train window (Overview grouping) ends after milestone due date'
  const quarterTitle = `${feature.title}${feature.project ? ` (${feature.project.name})` : ''}${feature.milestone ? ` - ${feature.milestone.name}` : ''}${lateVsMilestoneDue ? lateTitleSuffix : ''}`

  const handleResizePointerDown = (e: React.PointerEvent) => {
    if (!placement || !onResizeCostChange || sprintWidth == null || totalSprints == null) return
    e.preventDefault()
    e.stopPropagation()
    const handleEl = e.currentTarget
    const startX = e.clientX
    const startCost = effectiveFeatureCostSprints(feature, placement)
    const maxCost = Math.max(1, totalSprints - placement.startSprint)

    let lastCost = startCost
    setResizeHandleActive(true)
    onResizePreview?.(startCost)

    try {
      handleEl.setPointerCapture(e.pointerId)
    } catch {
      /* ignore if capture unsupported */
    }

    const onMove = (ev: PointerEvent) => {
      const deltaPx = ev.clientX - startX
      const deltaSprints = Math.round(deltaPx / sprintWidth)
      lastCost = Math.max(1, Math.min(maxCost, startCost + deltaSprints))
      onResizePreview?.(lastCost)
    }

    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      try {
        handleEl.releasePointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
      setResizeHandleActive(false)
      onResizePreview?.(null)
      if (lastCost !== startCost) {
        onResizeCostChange(lastCost)
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const resizeActive =
    Boolean(placement && onResizeCostChange && sprintWidth != null && totalSprints != null && !dragDisabled)

  const handlePointerDownCaptureMeasureGrab = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragDisabled || sprintWidth == null || !onRegisterDragGrabOffset) return
    if ((e.target as HTMLElement).closest('[data-feature-resize-edge]')) return

    const rect = e.currentTarget.getBoundingClientRect()
    const costSprints = placement
      ? effectiveFeatureCostSprints(feature, placement)
      : feature.costSprints
    const offsetPx = Math.max(0, Math.min(rect.width, e.clientX - rect.left))
    const rawSprints = Math.round(offsetPx / sprintWidth)
    onRegisterDragGrabOffset(Math.max(0, Math.min(costSprints, rawSprints)))
  }

  // Compact layout for unplaced sidebar
  if (isUnplaced) {
    return (
      <div
        ref={setNodeRef}
        data-testid="feature-card"
        onPointerDownCapture={handlePointerDownCaptureMeasureGrab}
        {...listeners}
        {...attributes}
        onClick={handleOpenDetailClick}
        className={clsx(
          'rounded-lg select-none overflow-hidden border-l-4 shadow-sm transition-shadow bg-white',
          dragDisabled ? 'cursor-default' : 'cursor-grab active:cursor-grabbing hover:shadow-md',
          isHiddenDragSource && 'opacity-0',
          isDragOverlay && 'shadow-lg ring-2 ring-black/10',
          lateVsMilestoneDue && 'ring-2 ring-red-600 bg-red-200 border-l-red-600'
        )}
        style={{
          ...style,
          borderLeftColor: lateVsMilestoneDue ? undefined : projectColor,
        }}
        title={lateVsMilestoneDue ? `${feature.title}${lateTitleSuffix}` : undefined}
      >
        <div className="p-2 flex flex-col gap-1 min-h-0 min-w-0">
          <div
            className="text-sm font-medium text-gray-900 line-clamp-2 break-words leading-snug"
            title={feature.title}
          >
            {feature.title}
          </div>
          <UnplacedFeatureMetaRow feature={feature} projectColor={projectColor} />
        </div>
      </div>
    )
  }

  // Quarter zoom - compact view with text wrapping
  if (zoomLevel === 'quarter') {
    return (
      <div
        ref={setNodeRef}
        data-testid="feature-card"
        onPointerDownCapture={handlePointerDownCaptureMeasureGrab}
        className={clsx(
          'h-full rounded select-none overflow-hidden border-l-4 shadow-sm transition-shadow relative',
          dragDisabled ? 'cursor-default' : 'hover:shadow-md',
          isHiddenDragSource && 'opacity-0',
          isDragOverlay && 'shadow-lg ring-2 ring-black/10',
          resizeHandleActive && 'ring-2 ring-inset ring-primary-500 z-20 shadow-md',
          lateVsMilestoneDue && 'ring-2 ring-red-600 z-[5]'
        )}
        style={{
          ...style,
          borderLeftColor: lateVsMilestoneDue ? '#dc2626' : projectColor,
          backgroundColor: lateVsMilestoneDue ? '#fca5a5' : mixColorWithWhite(projectColor, 0.75),
        }}
        title={quarterTitle}
      >
        <div
          className={clsx(
            'h-full flex items-center px-1.5 py-1 overflow-hidden',
            dragDisabled ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
          )}
          {...listeners}
          {...attributes}
          onClick={handleOpenDetailClick}
        >
          <span className="text-[10px] font-medium text-gray-800 leading-tight line-clamp-2 break-words">
            {feature.title}
          </span>
        </div>
        {resizeActive && (
          <div
            data-feature-resize-edge
            className="absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize z-10 hover:bg-black/10"
            onPointerDown={handleResizePointerDown}
            title="Drag to resize (this scenario)"
          />
        )}
      </div>
    )
  }

  // Month zoom - full layout for calendar
  return (
    <div
      ref={setNodeRef}
      data-testid="feature-card"
      onPointerDownCapture={handlePointerDownCaptureMeasureGrab}
      className={clsx(
        'h-full rounded-lg select-none overflow-hidden border-l-4 shadow-sm transition-shadow relative',
        dragDisabled ? 'cursor-default' : 'hover:shadow-md',
        isHiddenDragSource && 'opacity-0',
        isDragOverlay && 'shadow-lg ring-2 ring-black/10',
        resizeHandleActive && 'ring-2 ring-inset ring-primary-500 z-20 shadow-md',
        lateVsMilestoneDue && 'ring-2 ring-red-600 z-[5]'
      )}
      style={{
        ...style,
        borderLeftColor: lateVsMilestoneDue ? '#dc2626' : projectColor,
        backgroundColor: lateVsMilestoneDue ? '#fca5a5' : mixColorWithWhite(projectColor, 0.85),
      }}
      title={
        lateVsMilestoneDue
          ? `${feature.title}${feature.project ? ` (${feature.project.name})` : ''}${feature.milestone ? ` — ${feature.milestone.name}` : ''}${lateTitleSuffix}`
          : undefined
      }
    >
      <div
        ref={monthCardContentRef}
        className={clsx(
          'flex flex-col h-full p-2 min-h-0 min-w-0',
          dragDisabled ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
        )}
        {...listeners}
        {...attributes}
        onClick={handleOpenDetailClick}
      >
        <div className="flex-1 min-h-0 flex flex-col justify-start">
          <div
            className="text-sm font-medium text-gray-900 line-clamp-2 break-words leading-snug"
            title={feature.title}
          >
            {feature.title}
          </div>
        </div>

        <CalendarFeatureChipsRow
          feature={feature}
          projectColor={projectColor}
          containerRef={monthCardContentRef}
          rightReservedPx={resizeHandleActive ? 8 : 0}
          disableAbbreviation={resizeHandleActive}
        />
      </div>
      {resizeActive && (
        <div
          data-feature-resize-edge
          className="absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize z-10 hover:bg-black/10 rounded-r-lg"
          onPointerDown={handleResizePointerDown}
          title="Drag to resize (this scenario)"
        />
      )}
    </div>
  )
}
