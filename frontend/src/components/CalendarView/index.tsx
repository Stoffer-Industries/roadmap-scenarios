import { useMemo, useState, useEffect, useRef, useLayoutEffect, useCallback } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { subMonths } from 'date-fns'
import { sprintIndexForDate } from '@roadmap/shared'
import { useRoadmapSignals } from '../../hooks/useRoadmapSignals'
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  PointerSensor,
  useSensor,
  useSensors,
  DragStartEvent,
  DragEndEvent,
  DragMoveEvent,
  useDroppable,
} from '@dnd-kit/core'
import { MagnifyingGlassIcon, XMarkIcon, ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline'
import { scenariosApi, squadsApi, featuresApi, projectsApi, milestonesApi } from '../../api'
import { SPRINTS_PER_QUARTER } from '../../utils/featureQuarterDiff'
import { useSelectedScenarioIsDefault } from '../../hooks/useSelectedScenarioIsDefault'
import { useAppStore } from '../../store'
import { PLACEMENT_NO_MILESTONE_SENTINEL } from '../../constants/placementMilestone'
import type { FeaturePlacement, Feature, Milestone } from '../../types'
import { effectiveFeatureCostSprints, effectiveFeatureMilestoneId } from '../../utils/placementCost'
import SquadLane from './SquadLane'
import FeatureBlock from './FeatureBlock'
import TimelineHeader from './TimelineHeader'
import ReleasesLane from './ReleasesLane'
import FeatureModal from '../ListView/FeatureModal'
import { layoutMilestoneDueDateLabels } from '../../utils/milestoneDueDateLayout'
import { sprintMarkerCenterX } from '../../utils/timelineMarkerLayout'

// Constants for layout
const SPRINT_WIDTH_MONTH = 60 // pixels per sprint when zoomed to month
const SPRINT_WIDTH_QUARTER = 20 // pixels per sprint when zoomed to quarter (3x smaller)
const LANE_HEIGHT = 100

const CALENDAR_MILESTONE_DUE_TOGGLE_KEY = 'rs-calendar-show-milestone-due-dates'

function readMilestoneDueToggle(): boolean {
  try {
    return localStorage.getItem(CALENDAR_MILESTONE_DUE_TOGGLE_KEY) === '1'
  } catch {
    return false
  }
}

/** Feature left edge from hovered sprint column and grab offset (sprints from tile left to pointer at drag start). */
function clampDragStartSprint(
  hoverSprint: number,
  grabOffsetSprints: number,
  cost: number,
  totalSprints: number,
): number {
  const maxStart = Math.max(0, totalSprints - cost)
  return Math.max(0, Math.min(maxStart, hoverSprint - grabOffsetSprints))
}

/** PATCH `costSprintsOverride`: null when roadmap width matches global feature cost (same as resize). */
function costSprintsOverrideForPatch(feature: Feature, placement: FeaturePlacement | undefined): number | null {
  if (!placement) return null
  const eff = effectiveFeatureCostSprints(feature, placement)
  return eff === feature.costSprints ? null : eff
}

/** PATCH `milestoneIdOverride`: null when effective milestone matches global feature milestone. */
function milestoneIdOverrideForPatch(
  feature: Feature,
  placement: FeaturePlacement | undefined,
  scenarioFeatureOverride?: { milestoneIdOverride: string } | undefined
): string | null {
  if (!placement) return null
  const eff = effectiveFeatureMilestoneId(feature, placement, scenarioFeatureOverride)
  const base = effectiveFeatureMilestoneId(feature, undefined, scenarioFeatureOverride)
  if (eff === base) return null
  if (eff === null) return PLACEMENT_NO_MILESTONE_SENTINEL
  return eff
}

export default function CalendarView() {
  const queryClient = useQueryClient()
  const { currentScenarioId, zoomLevel, setZoomLevel } = useAppStore()
  const selectedScenarioIsDefault = useSelectedScenarioIsDefault()
  const calendarScrollRef = useRef<HTMLDivElement>(null)
  const [showMilestoneDueDates, setShowMilestoneDueDates] = useState(readMilestoneDueToggle)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [overSquadId, setOverSquadId] = useState<string | null>(null)
  const [overSprintNumber, setOverSprintNumber] = useState<number | null>(null)
  const [hiddenProjectIds, setHiddenProjectIds] = useState<Set<string>>(new Set())
  /** Sprint offset from left edge of dragged tile to activator (aligns blue preview + drop with grab point). */
  const [dragGrabOffsetSprints, setDragGrabOffsetSprints] = useState(0)
  /** Measured on the real card at pointerdown; dnd-kit's drag-start rect is often wrong for wide tiles. */
  const dragGrabOffsetFromPointerRef = useRef<number | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
  )

  const resetDragState = useCallback(() => {
    dragGrabOffsetFromPointerRef.current = null
    setActiveId(null)
    setOverSquadId(null)
    setOverSprintNumber(null)
    setDragGrabOffsetSprints(0)
  }, [])

  const registerDragGrabOffset = useCallback((offsetSprints: number) => {
    dragGrabOffsetFromPointerRef.current = offsetSprints
  }, [])

  const toggleProject = useCallback((projectId: string) => {
    setHiddenProjectIds(prev => {
      const next = new Set(prev)
      if (next.has(projectId)) {
        next.delete(projectId)
      } else {
        next.add(projectId)
      }
      return next
    })
  }, [])

  const persistMilestoneDueToggle = useCallback((value: boolean) => {
    setShowMilestoneDueDates(value)
    try {
      localStorage.setItem(CALENDAR_MILESTONE_DUE_TOGGLE_KEY, value ? '1' : '0')
    } catch {
      /* ignore */
    }
  }, [])

  // Cancel drag on Escape — don't move the ticket or call the API
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeId) {
        resetDragState()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [activeId, resetDragState])

  const { data: squads = [] } = useQuery({
    queryKey: ['squads'],
    queryFn: squadsApi.list,
  })

  const { data: features = [] } = useQuery({
    queryKey: ['features'],
    queryFn: () => featuresApi.list(),
  })

  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: projectsApi.list,
  })

  const { data: milestones = [] } = useQuery({
    queryKey: ['milestones'],
    queryFn: milestonesApi.list,
  })

  const { data: calendarMilestoneDueDates = [] } = useQuery({
    queryKey: ['milestoneDueDatesCalendar'],
    queryFn: milestonesApi.listDueDatesForCalendar,
    staleTime: 60_000,
  })

  const milestoneById = useMemo(() => {
    const m = new Map<string, Milestone>()
    milestones.forEach(ms => m.set(ms.id, ms))
    return m
  }, [milestones])

  const { data: placements = [] } = useQuery({
    queryKey: ['placements', currentScenarioId],
    queryFn: () => currentScenarioId ? scenariosApi.getPlacements(currentScenarioId) : Promise.resolve([]),
    enabled: !!currentScenarioId,
  })

  const { data: scenarioFeatureMilestoneOverrides = [] } = useQuery({
    queryKey: ['featureMilestoneOverrides', currentScenarioId],
    queryFn: () =>
      currentScenarioId ? scenariosApi.getFeatureMilestoneOverrides(currentScenarioId) : Promise.resolve([]),
    enabled: !!currentScenarioId,
  })

  const { data: scenarioFeatureStabilizationOverrides = [] } = useQuery({
    queryKey: ['featureStabilizationOverrides', currentScenarioId],
    queryFn: () =>
      currentScenarioId
        ? scenariosApi.getFeatureStabilizationOverrides(currentScenarioId)
        : Promise.resolve([]),
    enabled: !!currentScenarioId,
  })

  const { data: calendarReleases = [] } = useQuery({
    queryKey: ['calendar-releases', currentScenarioId],
    queryFn: () =>
      currentScenarioId ? scenariosApi.getCalendarReleases(currentScenarioId) : Promise.resolve([]),
    enabled: !!currentScenarioId,
  })

  const { data: currentScenario } = useQuery({
    queryKey: ['scenario', currentScenarioId],
    queryFn: () => currentScenarioId ? scenariosApi.get(currentScenarioId) : Promise.resolve(null),
    enabled: !!currentScenarioId,
  })

  const scenarioFeatureMilestoneOverrideByFeatureId = useMemo(() => {
    const m = new Map<string, { milestoneIdOverride: string }>()
    scenarioFeatureMilestoneOverrides.forEach(override => {
      m.set(override.featureId, { milestoneIdOverride: override.milestoneIdOverride })
    })
    return m
  }, [scenarioFeatureMilestoneOverrides])

  const scenarioFeatureStabilizationOverrideByFeatureId = useMemo(() => {
    const m = new Map<string, { allowStabilizationDelivery: boolean }>()
    scenarioFeatureStabilizationOverrides.forEach(override => {
      m.set(override.featureId, { allowStabilizationDelivery: override.allowStabilizationDelivery })
    })
    return m
  }, [scenarioFeatureStabilizationOverrides])

  const [isFixingMaintenance, setIsFixingMaintenance] = useState(false)
  const [detailFeature, setDetailFeature] = useState<Feature | null>(null)
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)

  const openFeatureDetail = (feature: Feature) => {
    setDetailFeature(feature)
    setIsDetailModalOpen(true)
  }

  useEffect(() => {
    if (selectedScenarioIsDefault) {
      setIsDetailModalOpen(false)
      setDetailFeature(null)
    }
  }, [selectedScenarioIsDefault])

  type PlacementPayload = {
    featureId: string
    squadId: string
    startSprint: number
    displayOrder: number
    costSprintsOverride?: number | null
    milestoneIdOverride?: string | null
    allowStabilizationDelivery?: boolean
  }

  const applyOptimisticPlacements = (scenarioId: string, newPlacements: PlacementPayload[]) => {
    const previousPlacements = queryClient.getQueryData<FeaturePlacement[]>(['placements', scenarioId]) ?? []
    const now = new Date().toISOString()
    const optimisticPlacements: FeaturePlacement[] = newPlacements.map(p => {
      const existing = previousPlacements.find(prev => prev.featureId === p.featureId)
      const co =
        p.costSprintsOverride !== undefined ? p.costSprintsOverride : (existing?.costSprintsOverride ?? null)
      const mo =
        p.milestoneIdOverride !== undefined ? p.milestoneIdOverride : (existing?.milestoneIdOverride ?? null)
      const stab =
        p.allowStabilizationDelivery !== undefined
          ? p.allowStabilizationDelivery
          : (existing?.allowStabilizationDelivery ?? false)
      return {
        id: existing?.id ?? `optimistic-${p.featureId}`,
        scenarioId,
        featureId: p.featureId,
        squadId: p.squadId,
        startSprint: p.startSprint,
        displayOrder: p.displayOrder,
        costSprintsOverride: co,
        milestoneIdOverride: mo,
        allowStabilizationDelivery: stab,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      }
    })
    queryClient.setQueryData(['placements', scenarioId], optimisticPlacements)
    return previousPlacements
  }

  const updatePlacementsMutation = useMutation({
    mutationFn: (vars: {
      scenarioId: string
      placements: PlacementPayload[]
      previousPlacements?: FeaturePlacement[]
    }) => scenariosApi.updatePlacements(vars.scenarioId, { placements: vars.placements }),
    onMutate: async ({ scenarioId }) => {
      await queryClient.cancelQueries({ queryKey: ['placements', scenarioId] })
    },
    onError: (_err, { scenarioId, previousPlacements }) => {
      if (previousPlacements != null) {
        queryClient.setQueryData(['placements', scenarioId], previousPlacements)
      }
    },
    onSettled: (_data, _err, { scenarioId }) => {
      queryClient.invalidateQueries({ queryKey: ['placements', scenarioId] })
    },
  })

  // Handle fixing maintenance for a quarter by shifting features
  const handleFixMaintenance = async (quarterIndex: number) => {
    if (!currentScenarioId || !currentScenario || selectedScenarioIsDefault) return

    const requiredMaintenance = currentScenario.maintenanceSprintsPerQuarter
    const totalSquadSprintsPerQuarter = SPRINTS_PER_QUARTER * squads.length
    const quarterStartSprint = quarterIndex * SPRINTS_PER_QUARTER
    const quarterEndSprint = quarterStartSprint + SPRINTS_PER_QUARTER

    // Calculate current usage in this quarter
    let usedSprintSlots = 0
    const placementsWithFeatures = placements.map(p => ({
      ...p,
      feature: features.find(f => f.id === p.featureId)!,
    })).filter(p => p.feature)

    for (const placement of placementsWithFeatures) {
      const featureStart = placement.startSprint
      const featureEnd =
        featureStart + effectiveFeatureCostSprints(placement.feature, placement)
      const overlapStart = Math.max(featureStart, quarterStartSprint)
      const overlapEnd = Math.min(featureEnd, quarterEndSprint)
      if (overlapEnd > overlapStart) {
        usedSprintSlots += (overlapEnd - overlapStart)
      }
    }

    const availableMaintenance = totalSquadSprintsPerQuarter - usedSprintSlots
    const squadSprintsToFree = requiredMaintenance - availableMaintenance

    if (squadSprintsToFree <= 0) return

    // Convert squad-sprints to timeline sprints (divide by number of squads, round up)
    const timelineSprintsToShift = Math.ceil(squadSprintsToFree / squads.length)

    setIsFixingMaintenance(true)

    try {
      // Find features that start in this quarter or later and shift them
      const newPlacements = placementsWithFeatures.map(p => {
        let newStartSprint = p.startSprint
        
        // If feature starts in this quarter or later, shift it
        if (p.startSprint >= quarterStartSprint) {
          newStartSprint = p.startSprint + timelineSprintsToShift
        }
        
        return {
          featureId: p.featureId,
          squadId: p.squadId,
          startSprint: newStartSprint,
          displayOrder: p.displayOrder,
          costSprintsOverride: p.costSprintsOverride ?? null,
          milestoneIdOverride: p.milestoneIdOverride ?? null,
          allowStabilizationDelivery: p.allowStabilizationDelivery ?? false,
        }
      })

      await scenariosApi.updatePlacements(currentScenarioId, { placements: newPlacements })
      queryClient.invalidateQueries({ queryKey: ['placements'] })
    } finally {
      setIsFixingMaintenance(false)
    }
  }

  // Calculate placement map: featureId -> placement
  const placementMap = useMemo(() => {
    const map = new Map<string, FeaturePlacement>()
    placements.forEach(p => map.set(p.featureId, p))
    return map
  }, [placements])

  // In scenario calendar detail mode, show the effective scenario cost in the modal.
  const detailFeatureForModal = useMemo(() => {
    if (!detailFeature) return null
    const detailPlacement = placementMap.get(detailFeature.id)
    const scenarioOverride = scenarioFeatureMilestoneOverrideByFeatureId.get(detailFeature.id)
    const effMid = effectiveFeatureMilestoneId(detailFeature, detailPlacement, scenarioOverride)
    return {
      ...detailFeature,
      costSprints: detailPlacement
        ? effectiveFeatureCostSprints(detailFeature, detailPlacement)
        : detailFeature.costSprints,
      milestoneId: effMid,
      milestone: effMid ? milestoneById.get(effMid) ?? null : null,
    }
  }, [detailFeature, placementMap, milestoneById, scenarioFeatureMilestoneOverrideByFeatureId])

  // Get features by squad (use placement.feature from API include; fallback to features list if missing)
  const featuresBySquad = useMemo(() => {
    const bySquad = new Map<string, (FeaturePlacement & { feature: Feature })[]>()
    squads.forEach(squad => bySquad.set(squad.id, []))
    
    placements.forEach(placement => {
      const feature = placement.feature ?? features.find(f => f.id === placement.featureId)
      if (feature && bySquad.has(placement.squadId)) {
        const scenarioOverride = scenarioFeatureMilestoneOverrideByFeatureId.get(feature.id)
        const effMid = effectiveFeatureMilestoneId(feature, placement, scenarioOverride)
        const effMilestone = effMid ? milestoneById.get(effMid) ?? null : null
        const displayFeature: Feature = {
          ...feature,
          milestoneId: effMid,
          milestone: effMilestone ?? undefined,
        }
        bySquad.get(placement.squadId)!.push({ ...placement, feature: displayFeature })
      }
    })

    // Sort by startSprint within each squad
    bySquad.forEach(items => {
      items.sort((a, b) => a.startSprint - b.startSprint)
    })

    return bySquad
  }, [placements, features, squads, milestoneById, scenarioFeatureMilestoneOverrideByFeatureId])

  // Get unplaced features
  const unplacedFeatures = useMemo(() => {
    return features
      .filter(f => !placementMap.has(f.id))
      .map(feature => {
        const scenarioOverride = scenarioFeatureMilestoneOverrideByFeatureId.get(feature.id)
        const effMid = effectiveFeatureMilestoneId(feature, undefined, scenarioOverride)
        return {
          ...feature,
          milestoneId: effMid,
          milestone: effMid ? milestoneById.get(effMid) ?? null : null,
        }
      })
  }, [features, placementMap, scenarioFeatureMilestoneOverrideByFeatureId, milestoneById])

  // ~56 sprints ≈ 2 calendar years from Jan 1 (14-day sprints); fits seeded release train through late 2027 at a 2026 anchor
  const totalSprints = 56
  
  // Sprint width based on zoom level
  const sprintWidth = zoomLevel === 'month' ? SPRINT_WIDTH_MONTH : SPRINT_WIDTH_QUARTER

  const currentSprint = useMemo(
    () => sprintIndexForDate(new Date(), totalSprints),
    [totalSprints],
  )

  const roadmapSignalContext = useMemo(() => {
    if (!currentScenario) return null

    const dueDateByProjectMilestone: Record<string, string> = {}
    calendarMilestoneDueDates
      .filter((row) => row.projectId && !hiddenProjectIds.has(row.projectId))
      .forEach((row) => {
        dueDateByProjectMilestone[`${row.projectId}:${row.milestoneId}`] = row.dueDate
      })

    const scenarioFeatureMilestoneOverrides: Record<string, { milestoneIdOverride: string }> = {}
    scenarioFeatureMilestoneOverrideByFeatureId.forEach((value, key) => {
      scenarioFeatureMilestoneOverrides[key] = value
    })

    const scenarioFeatureStabilizationOverrides: Record<string, { allowStabilizationDelivery: boolean }> = {}
    scenarioFeatureStabilizationOverrideByFeatureId.forEach((value, key) => {
      scenarioFeatureStabilizationOverrides[key] = value
    })

    return {
      features,
      placements: placements.map((p) => ({
        featureId: p.featureId,
        startSprint: p.startSprint,
        costSprintsOverride: p.costSprintsOverride,
        milestoneIdOverride: p.milestoneIdOverride,
        allowStabilizationDelivery: p.allowStabilizationDelivery,
      })),
      releases: calendarReleases,
      dueDateByProjectMilestone,
      scenarioFeatureMilestoneOverrides,
      scenarioFeatureStabilizationOverrides,
      hiddenProjectIds,
      maintenanceSprintsPerQuarter: currentScenario.maintenanceSprintsPerQuarter,
      squadCount: squads.length,
      totalTimelineSprints: totalSprints,
    }
  }, [
    currentScenario,
    features,
    placements,
    calendarReleases,
    calendarMilestoneDueDates,
    hiddenProjectIds,
    scenarioFeatureMilestoneOverrideByFeatureId,
    scenarioFeatureStabilizationOverrideByFeatureId,
    squads.length,
    totalSprints,
  ])

  const { featureSignals, quarterSignals } = useRoadmapSignals(roadmapSignalContext)

  const milestoneDueDateLines = useMemo(() => {
    const filtered = calendarMilestoneDueDates.filter(
      (row) => row.projectId && !hiddenProjectIds.has(row.projectId),
    )
    const withSprint = filtered.map((row) => ({
      ...row,
      sprint: sprintIndexForDate(new Date(`${row.dueDate}T12:00:00.000Z`), totalSprints),
    }))
    return withSprint
  }, [calendarMilestoneDueDates, hiddenProjectIds, totalSprints])

  const milestoneDueDateLayout = useMemo(
    () => layoutMilestoneDueDateLabels(milestoneDueDateLines, sprintWidth),
    [milestoneDueDateLines, sprintWidth],
  )

  const nowCenterX = useMemo(
    () => sprintMarkerCenterX(currentSprint, sprintWidth),
    [currentSprint, sprintWidth],
  )

  // Default horizontal scroll so ~1 month before today is at the left of the timeline (after sticky labels)
  useLayoutEffect(() => {
    if (!currentScenarioId) return
    const el = calendarScrollRef.current
    if (!el) return
    const anchorSprint = sprintIndexForDate(subMonths(new Date(), 1), totalSprints)
    const desired = anchorSprint * sprintWidth
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth)
    el.scrollLeft = Math.min(desired, maxScroll)
  }, [currentScenarioId, zoomLevel, sprintWidth, totalSprints])

  const handleDragStart = (event: DragStartEvent) => {
    if (selectedScenarioIsDefault) return
    const featureId = String(event.active.id)
    setActiveId(featureId)

    const placementsSnapshot =
      currentScenarioId != null
        ? queryClient.getQueryData<FeaturePlacement[]>(['placements', currentScenarioId]) ?? placements
        : placements
    const feature = features.find(f => String(f.id) === featureId)
    const placementForDragged = placementsSnapshot.find(p => String(p.featureId) === featureId)
    const draggedCost = feature
      ? placementForDragged
        ? effectiveFeatureCostSprints(feature, placementForDragged)
        : feature.costSprints
      : 1

    const fromPointer = dragGrabOffsetFromPointerRef.current
    dragGrabOffsetFromPointerRef.current = null

    let offsetSprints = 0
    if (fromPointer != null && Number.isFinite(fromPointer)) {
      offsetSprints = Math.max(0, Math.min(draggedCost, Math.round(fromPointer)))
    } else {
      const ae = event.activatorEvent
      const initialRect = event.active.rect.current?.initial
      if (ae && 'clientX' in ae && initialRect) {
        const raw = Math.round(((ae as PointerEvent).clientX - initialRect.left) / sprintWidth)
        offsetSprints = Math.max(0, Math.min(draggedCost, raw))
      }
    }
    setDragGrabOffsetSprints(offsetSprints)
  }

  const handleDragMove = (event: DragMoveEvent) => {
    const { over } = event
    if (over) {
      const overId = over.id as string
      const match = overId.match(/squad-(.+)-sprint-(\d+)/)
      if (match) {
        setOverSquadId(match[1])
        setOverSprintNumber(parseInt(match[2]))
        return
      }
    }
    setOverSquadId(null)
    setOverSprintNumber(null)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (selectedScenarioIsDefault) {
      resetDragState()
      return
    }
    if (!over || !currentScenarioId) {
      resetDragState()
      return
    }

    const featureId = String(active.id)
    const placementsSnapshot =
      queryClient.getQueryData<FeaturePlacement[]>(['placements', currentScenarioId]) ?? placements
    const feature = features.find(f => String(f.id) === featureId)
    const placementForDragged = placementsSnapshot.find(p => String(p.featureId) === featureId)
    const draggedCost = feature
      ? placementForDragged
        ? effectiveFeatureCostSprints(feature, placementForDragged)
        : feature.costSprints
      : 1
    const draggedCostOverridePatch =
      feature && placementForDragged ? costSprintsOverrideForPatch(feature, placementForDragged) : null
    const draggedMilestoneOverridePatch =
      feature && placementForDragged
        ? milestoneIdOverrideForPatch(
            feature,
            placementForDragged,
            scenarioFeatureMilestoneOverrideByFeatureId.get(feature.id)
          )
        : null
    const draggedStabilizationDelivery =
      placementForDragged?.allowStabilizationDelivery ??
      scenarioFeatureStabilizationOverrideByFeatureId.get(featureId)?.allowStabilizationDelivery ??
      false
    if (!feature) {
      resetDragState()
      return
    }

    // Parse the drop target
    // Format: squad-{squadId}-sprint-{sprintNumber} or unplaced
    const overId = over.id as string
    let newPlacements: PlacementPayload[]

    if (overId === 'unplaced') {
      newPlacements = placementsSnapshot
        .filter(p => String(p.featureId) !== featureId)
        .map(p => ({
          featureId: p.featureId,
          squadId: p.squadId,
          startSprint: p.startSprint,
          displayOrder: p.displayOrder,
          costSprintsOverride: p.costSprintsOverride ?? null,
          milestoneIdOverride: p.milestoneIdOverride ?? null,
          allowStabilizationDelivery: p.allowStabilizationDelivery ?? false,
        }))
    } else {
      const match = overId.match(/squad-(.+)-sprint-(\d+)/)
      if (!match) {
        resetDragState()
        return
      }

      const squadId = match[1]
      const hoverSprint = parseInt(match[2], 10)
      const startSprint = clampDragStartSprint(hoverSprint, dragGrabOffsetSprints, draggedCost, totalSprints)
      const otherPlacements = placementsSnapshot.filter(p => String(p.featureId) !== featureId)
    
    // Find features on the target squad that would overlap
    const squadPlacements = otherPlacements
      .filter(p => p.squadId === squadId)
      .sort((a, b) => a.startSprint - b.startSprint)

    // Calculate new positions with shifting
    const newPlacementsForSquad: PlacementPayload[] = []
    let currentPosition = 0
    let inserted = false

      squadPlacements.forEach(p => {
      const pFeature = features.find(f => String(f.id) === String(p.featureId))
      if (!pFeature) return
      const pCost = effectiveFeatureCostSprints(pFeature, p)

      // Check if we should insert the new feature before this one
      if (!inserted && startSprint <= p.startSprint) {
        newPlacementsForSquad.push({
          featureId,
          squadId,
          startSprint: Math.max(currentPosition, startSprint),
          displayOrder: newPlacementsForSquad.length,
          costSprintsOverride: draggedCostOverridePatch,
          milestoneIdOverride: draggedMilestoneOverridePatch,
          allowStabilizationDelivery: draggedStabilizationDelivery,
        })
        currentPosition = Math.max(currentPosition, startSprint) + draggedCost
        inserted = true
      }

      // Add existing feature, shifted if necessary
      newPlacementsForSquad.push({
        featureId: p.featureId,
        squadId: p.squadId,
        startSprint: Math.max(currentPosition, p.startSprint),
        displayOrder: newPlacementsForSquad.length,
        costSprintsOverride: p.costSprintsOverride ?? null,
        milestoneIdOverride: p.milestoneIdOverride ?? null,
        allowStabilizationDelivery: p.allowStabilizationDelivery ?? false,
      })
      currentPosition = Math.max(currentPosition, p.startSprint) + pCost
    })

    // If not inserted yet, add at the end
    if (!inserted) {
      newPlacementsForSquad.push({
        featureId,
        squadId,
        startSprint: Math.max(currentPosition, startSprint),
        displayOrder: newPlacementsForSquad.length,
        costSprintsOverride: draggedCostOverridePatch,
        milestoneIdOverride: draggedMilestoneOverridePatch,
        allowStabilizationDelivery: draggedStabilizationDelivery,
      })
    }

      // Combine with placements from other squads
      newPlacements = [
        ...otherPlacements.filter(p => p.squadId !== squadId).map(p => ({
          featureId: p.featureId,
          squadId: p.squadId,
          startSprint: p.startSprint,
          displayOrder: p.displayOrder,
          costSprintsOverride: p.costSprintsOverride ?? null,
          milestoneIdOverride: p.milestoneIdOverride ?? null,
          allowStabilizationDelivery: p.allowStabilizationDelivery ?? false,
        })),
        ...newPlacementsForSquad,
      ]
    }

    // Apply optimistic update synchronously before clearing drag state,
    // so when DragOverlay disappears the card is already rendered in its new position
    const previousPlacements = applyOptimisticPlacements(currentScenarioId, newPlacements)
    resetDragState()
    updatePlacementsMutation.mutate({
      scenarioId: currentScenarioId,
      placements: newPlacements,
      previousPlacements,
    })
  }

  const placementToPayload = (p: FeaturePlacement): PlacementPayload => ({
    featureId: p.featureId,
    squadId: p.squadId,
    startSprint: p.startSprint,
    displayOrder: p.displayOrder,
    costSprintsOverride: p.costSprintsOverride ?? null,
    milestoneIdOverride: p.milestoneIdOverride ?? null,
    allowStabilizationDelivery: p.allowStabilizationDelivery ?? false,
  })

  const handlePlacementCostResize = (featureId: string, newCostSprints: number) => {
    if (!currentScenarioId || selectedScenarioIsDefault) return
    const feature = features.find(f => f.id === featureId)
    if (!feature) return
    const placement = placements.find(p => p.featureId === featureId)
    if (!placement) return
    const maxCost = Math.max(1, totalSprints - placement.startSprint)
    const clamped = Math.max(1, Math.min(newCostSprints, maxCost))
    const override = clamped === feature.costSprints ? null : clamped
    const resizedPlacement = placements.find(p => p.featureId === featureId)
    if (!resizedPlacement) return

    const resizedSquadId = resizedPlacement.squadId
    const otherSquadsPayload = placements
      .filter(p => p.squadId !== resizedSquadId)
      .map(placementToPayload)

    // Reflow the resized squad to avoid overlaps, preserving original order/timeline intent.
    const resizedSquadPlacements = placements
      .filter(p => p.squadId === resizedSquadId)
      .sort((a, b) => a.startSprint - b.startSprint)

    const reflowedSquadPayload: PlacementPayload[] = []
    let currentPosition = 0
    resizedSquadPlacements.forEach(p => {
      const pFeature = features.find(f => f.id === p.featureId)
      if (!pFeature) return
      const isResized = p.featureId === featureId
      const cost = isResized ? clamped : effectiveFeatureCostSprints(pFeature, p)
      const startSprint = Math.max(currentPosition, p.startSprint)

      reflowedSquadPayload.push({
        featureId: p.featureId,
        squadId: p.squadId,
        startSprint,
        displayOrder: reflowedSquadPayload.length,
        costSprintsOverride: isResized ? override : p.costSprintsOverride ?? null,
        milestoneIdOverride: p.milestoneIdOverride ?? null,
        allowStabilizationDelivery: p.allowStabilizationDelivery ?? false,
      })

      currentPosition = startSprint + cost
    })

    const newPlacements: PlacementPayload[] = [...otherSquadsPayload, ...reflowedSquadPayload]
    const previousPlacements = applyOptimisticPlacements(currentScenarioId, newPlacements)
    updatePlacementsMutation.mutate({
      scenarioId: currentScenarioId,
      placements: newPlacements,
      previousPlacements,
    })
  }

  const activeFeature = useMemo(() => {
    if (!activeId) return null
    const feature = features.find(f => String(f.id) === activeId)
    if (!feature) return null
    const placement = placementMap.get(feature.id)
    const scenarioOverride = scenarioFeatureMilestoneOverrideByFeatureId.get(feature.id)
    const effMid = effectiveFeatureMilestoneId(feature, placement, scenarioOverride)
    return {
      ...feature,
      milestoneId: effMid,
      milestone: effMid ? milestoneById.get(effMid) ?? null : null,
    }
  }, [activeId, features, placementMap, scenarioFeatureMilestoneOverrideByFeatureId, milestoneById])
  /** Scenario-wide effective width for the dragged card (override + base); lane-local `placements` miss it on other squads. */
  const previewDragCostSprints = useMemo(() => {
    if (!activeFeature || !activeId || !currentScenarioId) return 1
    const list =
      queryClient.getQueryData<FeaturePlacement[]>(['placements', currentScenarioId]) ?? placements
    const pl = list.find(p => String(p.featureId) === activeId)
    return pl ? effectiveFeatureCostSprints(activeFeature, pl) : activeFeature.costSprints
  }, [activeFeature, activeId, currentScenarioId, placements, queryClient])

  if (!currentScenarioId) {
    return (
      <div className="h-full flex items-center justify-center text-gray-500">
        Select or create a scenario to view the calendar
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-4 px-6 py-3 border-b border-gray-200 bg-white">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <span className="text-sm font-medium text-gray-700 whitespace-nowrap">Project Filters:</span>
          {projects.length > 0 ? (
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {projects.map(project => {
                const isHidden = hiddenProjectIds.has(project.id)
                return (
                  <button
                    key={project.id}
                    onClick={() => toggleProject(project.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                      isHidden ? 'opacity-40' : 'opacity-100'
                    }`}
                    style={{
                      backgroundColor: project.color,
                      color: 'white',
                      ...(isHidden ? { boxShadow: `0 0 0 2px ${project.color}` } : {}),
                    }}
                    title={isHidden ? `Show ${project.name}` : `Hide ${project.name}`}
                  >
                    {project.name}
                  </button>
                )
              })}
            </div>
          ) : (
            <span className="text-sm text-gray-400">No projects</span>
          )}
        </div>
        <div className="flex items-center gap-4 text-sm text-gray-500">
          {selectedScenarioIsDefault && (
            <span className="text-amber-700 font-medium">Default scenario is read-only</span>
          )}
          {currentScenario && currentScenario.maintenanceSprintsPerQuarter > 0 && (
            <span>
              {currentScenario.maintenanceSprintsPerQuarter} maintenance sprints/quarter
            </span>
          )}
          <label className="flex items-center gap-2 cursor-pointer shrink-0 text-sm text-gray-700 select-none">
            <input
              type="checkbox"
              className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
              checked={showMilestoneDueDates}
              onChange={(e) => persistMilestoneDueToggle(e.target.checked)}
              data-testid="calendar-toggle-milestone-due-dates"
            />
            <span>Milestone due dates</span>
          </label>
          <div className="flex items-center gap-3">
            <span className="text-sm text-gray-600">Zoom:</span>
            <div className="flex rounded-lg border border-gray-300 overflow-hidden">
              <button
                onClick={() => setZoomLevel('month')}
                className={`px-3 py-1 text-sm ${
                  zoomLevel === 'month'
                    ? 'bg-primary-100 text-primary-700'
                    : 'bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                Month
              </button>
              <button
                onClick={() => setZoomLevel('quarter')}
                className={`px-3 py-1 text-sm border-l border-gray-300 ${
                  zoomLevel === 'quarter'
                    ? 'bg-primary-100 text-primary-700'
                    : 'bg-white text-gray-600 hover:bg-gray-50'
                }`}
              >
                Quarter
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 flex overflow-hidden">
        <DndContext
          sensors={sensors}
          collisionDetection={pointerWithin}
          onDragStart={handleDragStart}
          onDragMove={handleDragMove}
          onDragEnd={handleDragEnd}
          onDragCancel={resetDragState}
        >
          {/* Unplaced features sidebar */}
          <UnplacedSidebar
            features={unplacedFeatures}
            hiddenProjectIds={hiddenProjectIds}
            sprintWidth={sprintWidth}
            draggingFeatureId={activeId}
            onOpenFeatureDetail={selectedScenarioIsDefault ? undefined : openFeatureDetail}
            dragDisabled={!!selectedScenarioIsDefault}
            onRegisterDragGrabOffset={
              selectedScenarioIsDefault ? undefined : registerDragGrabOffset
            }
          />

          {/* Calendar grid */}
          <div
            ref={calendarScrollRef}
            data-testid="calendar-scroll"
            className="flex-1 overflow-auto"
          >
            <div className="min-w-max relative">
              {/* Timeline header */}
              <TimelineHeader
                totalSprints={totalSprints}
                sprintWidth={sprintWidth}
                zoomLevel={zoomLevel}
                placements={Object.values(Object.fromEntries(
                  featuresBySquad.entries()
                )).flat()}
                squads={squads}
                scenario={currentScenario}
                onFixMaintenance={selectedScenarioIsDefault ? undefined : handleFixMaintenance}
                isFixing={isFixingMaintenance}
                quarterSignals={quarterSignals}
                showMilestoneDueDates={showMilestoneDueDates}
                milestoneDueDateLayout={milestoneDueDateLayout.items}
                milestoneDueDateRowCount={milestoneDueDateLayout.rowCount}
                currentSprint={currentSprint}
              />

              {/* Releases lane */}
              <ReleasesLane
                scenarioId={currentScenarioId}
                readOnly={!!selectedScenarioIsDefault}
                releases={calendarReleases}
                totalSprints={totalSprints}
                sprintWidth={sprintWidth}
                laneHeight={LANE_HEIGHT * 0.7}
                milestoneDueDateItems={
                  showMilestoneDueDates ? milestoneDueDateLayout.items : []
                }
                nowCenterX={nowCenterX}
              />

              {/* Squad lanes */}
              {squads.map((squad, squadIndex) => (
                <SquadLane
                  key={squad.id}
                  squad={squad}
                  placements={featuresBySquad.get(squad.id) || []}
                  hiddenProjectIds={hiddenProjectIds}
                  featureSignals={featureSignals}
                  totalSprints={totalSprints}
                  sprintWidth={sprintWidth}
                  laneHeight={LANE_HEIGHT}
                  zoomLevel={zoomLevel}
                  activeFeature={activeFeature}
                  isHovering={overSquadId === squad.id}
                  hoverSprintNumber={overSquadId === squad.id ? overSprintNumber : null}
                  onOpenFeatureDetail={selectedScenarioIsDefault ? undefined : openFeatureDetail}
                  dragDisabled={!!selectedScenarioIsDefault}
                  onResizePlacementCost={
                    selectedScenarioIsDefault ? undefined : handlePlacementCostResize
                  }
                  dragGrabOffsetSprints={activeId ? dragGrabOffsetSprints : 0}
                  previewDragCostSprints={previewDragCostSprints}
                  onRegisterDragGrabOffset={
                    selectedScenarioIsDefault ? undefined : registerDragGrabOffset
                  }
                  milestoneDueDateItems={
                    showMilestoneDueDates ? milestoneDueDateLayout.items : []
                  }
                  nowCenterX={nowCenterX}
                  showNowCursorTestId={squadIndex === 0}
                />
              ))}
            </div>
          </div>

          <DragOverlay>
            {activeFeature && (
              <div
                style={{
                  width: previewDragCostSprints * sprintWidth - 4,
                  minHeight: LANE_HEIGHT - 16,
                }}
              >
                <FeatureBlock
                  feature={activeFeature}
                  isDragOverlay
                  zoomLevel={zoomLevel}
                  signals={featureSignals.get(String(activeFeature.id)) ?? []}
                />
              </div>
            )}
          </DragOverlay>
        </DndContext>
      </div>

      <FeatureModal
        isOpen={isDetailModalOpen}
        onClose={() => setIsDetailModalOpen(false)}
        feature={detailFeatureForModal}
      />
    </div>
  )
}

// Separate component for unplaced sidebar with droppable
function UnplacedSidebar({
  features,
  hiddenProjectIds = new Set<string>(),
  sprintWidth,
  draggingFeatureId,
  onOpenFeatureDetail,
  dragDisabled = false,
  onRegisterDragGrabOffset,
}: {
  features: Feature[]
  hiddenProjectIds?: Set<string>
  sprintWidth: number
  draggingFeatureId: string | null
  onOpenFeatureDetail?: (feature: Feature) => void
  dragDisabled?: boolean
  onRegisterDragGrabOffset?: (offsetSprints: number) => void
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: 'unplaced',
  })

  const [isCollapsed, setIsCollapsed] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedProjectId, setSelectedProjectId] = useState<string>('')
  const [selectedMilestoneId, setSelectedMilestoneId] = useState<string>('')

  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: projectsApi.list,
  })

  const { data: milestones = [] } = useQuery({
    queryKey: ['milestones'],
    queryFn: milestonesApi.list,
  })

  const visibleFeatures = useMemo(
    () =>
      features.filter(
        feature => !feature.projectId || !hiddenProjectIds.has(feature.projectId)
      ),
    [features, hiddenProjectIds]
  )

  // Filter features based on search and filters
  const filteredFeatures = useMemo(() => {
    return visibleFeatures.filter(feature => {
      // Search filter (title or description)
      if (searchTerm) {
        const search = searchTerm.toLowerCase()
        const matchesTitle = feature.title.toLowerCase().includes(search)
        const matchesDescription = feature.description?.toLowerCase().includes(search)
        if (!matchesTitle && !matchesDescription) return false
      }

      // Project filter
      if (selectedProjectId && feature.projectId !== selectedProjectId) {
        return false
      }

      // Milestone filter
      if (selectedMilestoneId && feature.milestoneId !== selectedMilestoneId) {
        return false
      }

      return true
    })
  }, [visibleFeatures, searchTerm, selectedProjectId, selectedMilestoneId])

  const hasActiveFilters = searchTerm || selectedProjectId || selectedMilestoneId

  const clearFilters = () => {
    setSearchTerm('')
    setSelectedProjectId('')
    setSelectedMilestoneId('')
  }

  // Collapsed state
  if (isCollapsed) {
    return (
      <div 
        ref={setNodeRef}
        className={`w-10 border-r border-gray-200 bg-gray-50 flex flex-col items-center py-3 transition-colors ${
          isOver ? 'bg-red-50' : ''
        }`}
      >
        <button
          onClick={() => setIsCollapsed(false)}
          className="p-1.5 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded"
          title="Expand sidebar"
        >
          <ChevronRightIcon className="w-5 h-5" />
        </button>
        {visibleFeatures.length > 0 && (
          <div className="mt-2 w-6 h-6 rounded-full bg-primary-100 text-primary-700 text-xs font-medium flex items-center justify-center">
            {visibleFeatures.length}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="w-72 border-r border-gray-200 bg-gray-50 flex flex-col">
      <div className="px-4 py-3 border-b border-gray-200 bg-white">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-medium text-gray-900">Unplaced Features</h3>
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-500">
              {filteredFeatures.length}{hasActiveFilters ? ` / ${visibleFeatures.length}` : ''}
            </span>
            <button
              onClick={() => setIsCollapsed(true)}
              className="p-1 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded"
              title="Collapse sidebar"
            >
              <ChevronLeftIcon className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search input */}
        <div className="relative mb-2">
          <MagnifyingGlassIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search features..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-8 py-1.5 text-sm border border-gray-300 rounded-md focus:ring-1 focus:ring-primary-500 focus:border-primary-500"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
            >
              <XMarkIcon className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Filters */}
        <div className="flex gap-2">
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="flex-1 text-xs py-1.5 px-2 border border-gray-300 rounded-md focus:ring-1 focus:ring-primary-500 focus:border-primary-500 bg-white"
          >
            <option value="">All Projects</option>
            {projects.map(project => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>

          <select
            value={selectedMilestoneId}
            onChange={(e) => setSelectedMilestoneId(e.target.value)}
            className="flex-1 text-xs py-1.5 px-2 border border-gray-300 rounded-md focus:ring-1 focus:ring-primary-500 focus:border-primary-500 bg-white"
          >
            <option value="">All Milestones</option>
            {milestones.map(milestone => (
              <option key={milestone.id} value={milestone.id}>
                {milestone.name}
              </option>
            ))}
          </select>
        </div>

        {/* Clear filters */}
        {hasActiveFilters && (
          <button
            onClick={clearFilters}
            className="mt-2 text-xs text-primary-600 hover:text-primary-700"
          >
            Clear filters
          </button>
        )}
      </div>

      <div
        ref={setNodeRef}
        className={`flex-1 overflow-y-auto p-3 space-y-2 transition-colors ${
          isOver ? 'bg-red-50' : ''
        }`}
      >
        {filteredFeatures.map(feature => (
          <FeatureBlock
            key={feature.id}
            feature={feature}
            isUnplaced
            isHiddenDragSource={
              draggingFeatureId != null && String(draggingFeatureId) === String(feature.id)
            }
            dragDisabled={dragDisabled}
            onOpenDetail={onOpenFeatureDetail}
            sprintWidth={sprintWidth}
            onRegisterDragGrabOffset={onRegisterDragGrabOffset}
          />
        ))}
        {filteredFeatures.length === 0 && features.length > 0 && (
          <p className="text-sm text-gray-500 text-center py-4">
            {visibleFeatures.length === 0 ? 'No unplaced features for visible projects' : 'No features match filters'}
          </p>
        )}
        {features.length === 0 && (
          <p className="text-sm text-gray-500 text-center py-4">
            All features are placed
          </p>
        )}
      </div>
    </div>
  )
}
