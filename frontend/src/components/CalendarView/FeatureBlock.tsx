import { useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { useDraggable } from '@dnd-kit/core'
import clsx from 'clsx'
import { primaryRoadmapSignal, type RoadmapSignal } from '@roadmap/shared'
import RoadmapSignalCardChrome, { getRoadmapSignalTabWidth } from '../common/RoadmapSignalCardChrome'
import { MilestoneChip, ProjectChip } from '../common/ProjectMilestoneChips'
import type { Feature, FeaturePlacement } from '../../types'
import { effectiveFeatureCostSprints } from '../../utils/placementCost'

// Mix a hex color with white to create a lighter, fully opaque version
function mixColorWithWhite(hex: string, whiteMix: number): string {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)

  const newR = Math.round(r + (255 - r) * whiteMix)
  const newG = Math.round(g + (255 - g) * whiteMix)
  const newB = Math.round(b + (255 - b) * whiteMix)

  return `rgb(${newR}, ${newG}, ${newB})`
}

interface FeatureBlockProps {
  feature: Feature
  placement?: FeaturePlacement
  isUnplaced?: boolean
  isHiddenDragSource?: boolean
  isDragOverlay?: boolean
  zoomLevel?: 'month' | 'quarter'
  dragDisabled?: boolean
  onOpenDetail?: (feature: Feature) => void
  sprintWidth?: number
  totalSprints?: number
  onResizeCostChange?: (newCostSprints: number) => void
  onResizePreview?: (costSprints: number | null) => void
  onRegisterDragGrabOffset?: (offsetSprints: number) => void
  signals?: RoadmapSignal[]
}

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
    setAbbreviateLevel(0)
  }, deps)

  useLayoutEffect(() => {
    const row = rowRef.current
    if (!row) return

    const update = () => {
      if (disabled) return

      const container = options?.containerRef?.current ?? row.parentElement
      const availableWidth = Math.max(0, (container?.clientWidth ?? row.clientWidth) - rightReservedPx)
      const requiredWidth = row.scrollWidth
      const overflow = requiredWidth > availableWidth + 1

      if (!overflow) return
      setAbbreviateLevel((current) => (current < 2 ? ((current + 1) as 1 | 2) : current))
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
  const { rowRef, abbreviateLevel } = useAbbreviateChipMetaRow(
    [feature.project?.id, feature.project?.name, feature.milestone?.id, feature.milestone?.name],
    { containerRef, rightReservedPx, disabled: disableAbbreviation },
  )

  if (!feature.project && !feature.milestone) return null

  return (
    <div ref={rowRef} className="flex gap-1 flex-nowrap justify-start items-end min-w-0 mt-auto pt-0.5">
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

function UnplacedFeatureMetaRow({ feature, projectColor }: { feature: Feature; projectColor: string }) {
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
  signals = [],
}: FeatureBlockProps) {
  const [resizeHandleActive, setResizeHandleActive] = useState(false)
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: feature.id,
    disabled: dragDisabled || isDragOverlay,
  })

  const handleOpenDetailClick = (e: React.MouseEvent) => {
    if (!onOpenDetail || isHiddenDragSource) return
    e.stopPropagation()
    onOpenDetail(feature)
  }

  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined

  const projectColor = feature.project?.color || '#6b7280'
  const monthCardContentRef = useRef<HTMLDivElement>(null)
  const primarySignal = primaryRoadmapSignal(signals)
  const signalTooltip = primarySignal?.detail
  const chromeSize = zoomLevel === 'quarter' || isUnplaced ? 'sm' : 'md'
  const hasSignalOverlay = signals.length > 0
  const signalTabWidth = getRoadmapSignalTabWidth(chromeSize)
  const signalTitleReservePx = hasSignalOverlay ? signalTabWidth + 4 : 0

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
      /* ignore */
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
    const costSprints = placement ? effectiveFeatureCostSprints(feature, placement) : feature.costSprints
    const offsetPx = Math.max(0, Math.min(rect.width, e.clientX - rect.left))
    const rawSprints = Math.round(offsetPx / sprintWidth)
    onRegisterDragGrabOffset(Math.max(0, Math.min(costSprints, rawSprints)))
  }

  const cardShellClass = clsx(
    'select-none overflow-hidden shadow-sm transition-shadow flex flex-col min-h-0',
    isUnplaced ? 'rounded-lg bg-white' : zoomLevel === 'quarter' ? 'h-full rounded' : 'h-full rounded-lg',
    dragDisabled ? 'cursor-default' : isUnplaced ? 'cursor-grab active:cursor-grabbing hover:shadow-md' : 'hover:shadow-md',
    isHiddenDragSource && 'opacity-0',
    isDragOverlay && 'shadow-lg ring-2 ring-black/10',
    resizeHandleActive && 'ring-2 ring-inset ring-primary-500 z-20 shadow-md',
  )

  const cardShellStyle = {
    ...style,
    backgroundColor: isUnplaced ? undefined : mixColorWithWhite(projectColor, zoomLevel === 'quarter' ? 0.75 : 0.85),
  }
  const cardBodyBackground =
    isUnplaced ? '#ffffff' : mixColorWithWhite(projectColor, zoomLevel === 'quarter' ? 0.75 : 0.85)

  const dragSurfaceClass = clsx(
    'flex flex-col flex-1 min-h-0 min-w-0',
    !dragDisabled && !isUnplaced && (zoomLevel === 'quarter' ? 'cursor-grab active:cursor-grabbing' : 'cursor-grab active:cursor-grabbing'),
    isUnplaced ? 'p-2 gap-1' : zoomLevel === 'quarter' ? 'px-1.5 py-1 justify-center' : 'p-2',
  )

  const titleClass = clsx(
    'font-medium text-gray-900 break-words leading-snug shrink-0',
    zoomLevel === 'quarter' ? 'text-[10px] leading-tight line-clamp-2' : 'text-sm line-clamp-2',
  )
  const titleStyle = signalTitleReservePx > 0 ? { paddingRight: signalTitleReservePx } : undefined

  if (isUnplaced) {
    return (
      <div
        ref={setNodeRef}
        data-testid="feature-card"
        data-feature-title={feature.title}
        onPointerDownCapture={handlePointerDownCaptureMeasureGrab}
        {...listeners}
        {...attributes}
        onClick={handleOpenDetailClick}
        className={clsx(cardShellClass, 'relative')}
        style={cardShellStyle}
        title={signalTooltip}
      >
        {signals.length > 0 && (
          <RoadmapSignalCardChrome
            signals={signals}
            variant="feature"
            size={chromeSize}
            backgroundColor={cardBodyBackground}
          />
        )}
        <div className={dragSurfaceClass}>
          <div className="text-sm font-medium text-gray-900 line-clamp-2 break-words leading-snug shrink-0" style={titleStyle} title={feature.title}>
            {feature.title}
          </div>
          <UnplacedFeatureMetaRow feature={feature} projectColor={projectColor} />
        </div>
      </div>
    )
  }

  return (
    <div
      ref={setNodeRef}
      data-testid="feature-card"
      data-feature-title={feature.title}
      onPointerDownCapture={handlePointerDownCaptureMeasureGrab}
      className={clsx(cardShellClass, 'relative')}
      style={cardShellStyle}
      title={signalTooltip ?? undefined}
    >
      {signals.length > 0 && (
        <RoadmapSignalCardChrome
          signals={signals}
          variant="feature"
          size={chromeSize}
          backgroundColor={cardBodyBackground}
        />
      )}
      <div
        ref={monthCardContentRef}
        className={dragSurfaceClass}
        {...listeners}
        {...attributes}
        onClick={handleOpenDetailClick}
      >
        {zoomLevel === 'quarter' ? (
          <span className={titleClass} style={titleStyle}>
            {feature.title}
          </span>
        ) : (
          <>
            <div className={titleClass} style={titleStyle} title={feature.title}>
              {feature.title}
            </div>
            <CalendarFeatureChipsRow
              feature={feature}
              projectColor={projectColor}
              containerRef={monthCardContentRef}
              rightReservedPx={resizeHandleActive ? 8 : 0}
              disableAbbreviation={resizeHandleActive}
            />
          </>
        )}
      </div>

      {resizeActive && (
        <div
          data-feature-resize-edge
          className={clsx(
            'absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize z-10 hover:bg-black/10',
            zoomLevel !== 'quarter' && 'rounded-r-lg',
          )}
          onPointerDown={handleResizePointerDown}
          title="Drag to resize (this scenario)"
        />
      )}
    </div>
  )
}
