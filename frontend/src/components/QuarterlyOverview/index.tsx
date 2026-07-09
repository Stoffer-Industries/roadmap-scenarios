import { useCallback, useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Dialog } from '@headlessui/react'
import { PlusIcon, Cog6ToothIcon, ArrowLeftIcon, ArrowRightIcon } from '@heroicons/react/24/outline'
import { scenariosApi, featuresApi, milestonesApi, projectsApi, overviewRowsApi } from '../../api'
import { useScenarioCalendarReleases } from '../../hooks/useScenarioCalendarReleases'
import { MilestoneChip, ProjectChip } from '../common/ProjectMilestoneChips'
import { useAppStore } from '../../store'
import type { Release, Feature, FeaturePlacement, Milestone, Project, OverviewRow } from '../../types'
import {
  getFeatureQuarterDiff,
  getMilestoneGroupQuarterDiff,
  SPRINTS_PER_QUARTER,
} from '../../utils/featureQuarterDiff'
import { useRoadmapSignals } from '../../hooks/useRoadmapSignals'
import {
  computeMilestoneGroupsForRelease,
  maxGroupCompletionEndSprint,
} from '../../utils/overviewReleaseMilestoneGroups'
import { PLACEMENT_NO_MILESTONE_SENTINEL } from '../../constants/placementMilestone'
import { effectiveFeatureMilestoneId } from '../../utils/placementCost'
import { formatReleaseEndDate, primaryRoadmapSignal } from '@roadmap/shared'
import RoadmapSignalCardChrome, { getRoadmapSignalCardBorderStyle } from '../common/RoadmapSignalCardChrome'

// Helper function to lighten a hex color for backgrounds
function lightenColor(hex: string, percent: number = 85): string {
  const color = hex.replace('#', '')
  
  const r = parseInt(color.substring(0, 2), 16)
  const g = parseInt(color.substring(2, 4), 16)
  const b = parseInt(color.substring(4, 6), 16)
  
  const lightenChannel = (value: number) => Math.min(255, Math.floor(value + (255 - value) * (percent / 100)))
  
  const newR = lightenChannel(r).toString(16).padStart(2, '0')
  const newG = lightenChannel(g).toString(16).padStart(2, '0')
  const newB = lightenChannel(b).toString(16).padStart(2, '0')
  
  return `#${newR}${newG}${newB}`
}

export default function QuarterlyOverview() {
  const { currentScenarioId } = useAppStore()
  const [isRowModalOpen, setIsRowModalOpen] = useState(false)
  const [editingRow, setEditingRow] = useState<OverviewRow | null>(null)
  const [hiddenProjectIds, setHiddenProjectIds] = useState<Set<string>>(new Set())

  // Toggle project visibility
  const toggleProject = (projectId: string) => {
    setHiddenProjectIds(prev => {
      const next = new Set(prev)
      if (next.has(projectId)) {
        next.delete(projectId)
      } else {
        next.add(projectId)
      }
      return next
    })
  }

  const { data: scenarios = [] } = useQuery({
    queryKey: ['scenarios'],
    queryFn: scenariosApi.list,
  })

  const baselineScenario = useMemo(
    () => scenarios.find(s => s.isDefault) ?? null,
    [scenarios]
  )
  const baselineScenarioId = baselineScenario?.id ?? null

  const { scenarioReleases } = useScenarioCalendarReleases(currentScenarioId)
  const { scenarioReleases: baselineScenarioReleases } = useScenarioCalendarReleases(baselineScenarioId)

  const baselineReleaseById = useMemo(() => {
    const map = new Map<string, Release>()
    baselineScenarioReleases.forEach(r => map.set(r.id, r))
    return map
  }, [baselineScenarioReleases])

  const { data: features = [] } = useQuery({
    queryKey: ['features'],
    queryFn: () => featuresApi.list(),
  })

  const { data: milestones = [] } = useQuery({
    queryKey: ['milestones'],
    queryFn: milestonesApi.list,
  })

  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: projectsApi.list,
  })

  const { data: placements = [] } = useQuery({
    queryKey: ['placements', currentScenarioId],
    queryFn: () => currentScenarioId ? scenariosApi.getPlacements(currentScenarioId) : Promise.resolve([]),
    enabled: !!currentScenarioId,
  })

  const { data: baselinePlacements = [] } = useQuery({
    queryKey: ['placements', baselineScenarioId],
    queryFn: () => baselineScenarioId ? scenariosApi.getPlacements(baselineScenarioId) : Promise.resolve([]),
    enabled: !!baselineScenarioId,
  })

  const { data: currentScenarioFeatureMilestoneOverrides = [] } = useQuery({
    queryKey: ['featureMilestoneOverrides', currentScenarioId],
    queryFn: () =>
      currentScenarioId ? scenariosApi.getFeatureMilestoneOverrides(currentScenarioId) : Promise.resolve([]),
    enabled: !!currentScenarioId,
  })

  const { data: baselineScenarioFeatureMilestoneOverrides = [] } = useQuery({
    queryKey: ['featureMilestoneOverrides', baselineScenarioId],
    queryFn: () =>
      baselineScenarioId
        ? scenariosApi.getFeatureMilestoneOverrides(baselineScenarioId)
        : Promise.resolve([]),
    enabled: !!baselineScenarioId,
  })

  const { data: currentScenarioFeatureStabilizationOverrides = [] } = useQuery({
    queryKey: ['featureStabilizationOverrides', currentScenarioId],
    queryFn: () =>
      currentScenarioId
        ? scenariosApi.getFeatureStabilizationOverrides(currentScenarioId)
        : Promise.resolve([]),
    enabled: !!currentScenarioId,
  })

  const { data: overviewRows = [] } = useQuery({
    queryKey: ['overviewRows'],
    queryFn: overviewRowsApi.list,
  })

  const { data: milestoneDueDates = [] } = useQuery({
    queryKey: ['milestoneDueDatesCalendar'],
    queryFn: milestonesApi.listDueDatesForCalendar,
    staleTime: 60_000,
  })

  // Due date (ISO string) keyed by `${projectId}:${milestoneId}` for late-delivery checks.
  const dueDateByProjectMilestone = useMemo(() => {
    const map = new Map<string, string>()
    milestoneDueDates.forEach(row => {
      if (!row.projectId) return
      map.set(`${row.projectId}:${row.milestoneId}`, row.dueDate)
    })
    return map
  }, [milestoneDueDates])

  // Build baseline placement map for comparison
  const baselinePlacementMap = useMemo(() => {
    const map = new Map<string, FeaturePlacement>()
    baselinePlacements.forEach(p => map.set(p.featureId, p))
    return map
  }, [baselinePlacements])

  // Build maps for quick lookup
  const placementMap = useMemo(() => {
    const map = new Map<string, FeaturePlacement>()
    placements.forEach(p => map.set(p.featureId, p))
    return map
  }, [placements])

  const milestoneMap = useMemo(() => {
    const map = new Map<string, Milestone>()
    milestones.forEach(m => map.set(m.id, m))
    return map
  }, [milestones])

  const projectMap = useMemo(() => {
    const map = new Map<string, Project>()
    projects.forEach(p => map.set(p.id, p))
    return map
  }, [projects])

  const currentScenarioFeatureMilestoneOverrideMap = useMemo(() => {
    const map = new Map<string, { milestoneIdOverride: string }>()
    currentScenarioFeatureMilestoneOverrides.forEach(override =>
      map.set(override.featureId, { milestoneIdOverride: override.milestoneIdOverride })
    )
    return map
  }, [currentScenarioFeatureMilestoneOverrides])

  const baselineScenarioFeatureMilestoneOverrideMap = useMemo(() => {
    const map = new Map<string, { milestoneIdOverride: string }>()
    baselineScenarioFeatureMilestoneOverrides.forEach(override =>
      map.set(override.featureId, { milestoneIdOverride: override.milestoneIdOverride })
    )
    return map
  }, [baselineScenarioFeatureMilestoneOverrides])

  const currentScenarioFeatureStabilizationOverrideMap = useMemo(() => {
    const map = new Map<string, { allowStabilizationDelivery: boolean }>()
    currentScenarioFeatureStabilizationOverrides.forEach(override =>
      map.set(override.featureId, { allowStabilizationDelivery: override.allowStabilizationDelivery })
    )
    return map
  }, [currentScenarioFeatureStabilizationOverrides])

  const baselineFeaturesByGroupKey = useMemo(() => {
    const map = new Map<string, Feature[]>()

    features.forEach(feature => {
      const baselinePlacement = baselinePlacementMap.get(feature.id)
      if (!baselinePlacement) return

      const baselineMilestoneId = effectiveFeatureMilestoneId(
        feature,
        baselinePlacement,
        baselineScenarioFeatureMilestoneOverrideMap.get(feature.id)
      )
      const key = `${baselineMilestoneId ?? 'no-milestone'}:${feature.projectId ?? 'null'}`
      const group = map.get(key)
      if (group) group.push(feature)
      else map.set(key, [feature])
    })

    return map
  }, [features, baselinePlacementMap, baselineScenarioFeatureMilestoneOverrideMap])

  const currentScenario = useMemo(
    () => scenarios.find((s) => s.id === currentScenarioId) ?? null,
    [scenarios, currentScenarioId],
  )

  const roadmapSignalContext = useMemo(() => {
    if (!currentScenario) return null

    const dueDateRecord: Record<string, string> = {}
    dueDateByProjectMilestone.forEach((value, key) => {
      dueDateRecord[key] = value
    })

    const scenarioFeatureMilestoneOverrides: Record<string, { milestoneIdOverride: string }> = {}
    currentScenarioFeatureMilestoneOverrideMap.forEach((value, key) => {
      scenarioFeatureMilestoneOverrides[key] = value
    })

    const scenarioFeatureStabilizationOverrides: Record<string, { allowStabilizationDelivery: boolean }> = {}
    currentScenarioFeatureStabilizationOverrideMap.forEach((value, key) => {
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
      releases: scenarioReleases,
      dueDateByProjectMilestone: dueDateRecord,
      scenarioFeatureMilestoneOverrides,
      scenarioFeatureStabilizationOverrides,
      hiddenProjectIds,
    }
  }, [
    currentScenario,
    features,
    placements,
    scenarioReleases,
    dueDateByProjectMilestone,
    currentScenarioFeatureMilestoneOverrideMap,
    currentScenarioFeatureStabilizationOverrideMap,
    hiddenProjectIds,
  ])

  const { milestoneGroupSignals } = useRoadmapSignals(roadmapSignalContext)

  // Calculate which quarter a sprint falls into (1-indexed)
  const getQuarter = (sprint: number) => Math.floor(sprint / SPRINTS_PER_QUARTER) + 1

  // Get year for a quarter
  const getYearForQuarter = (quarter: number) => {
    const baseYear = new Date().getFullYear()
    return baseYear + Math.floor((quarter - 1) / 4)
  }

  // Get display quarter (1-4)
  const getDisplayQuarter = (quarter: number) => ((quarter - 1) % 4) + 1

  // Group releases by quarter they START in
  const releasesByQuarter = useMemo(() => {
    const grouped = new Map<number, Release[]>()
    
    scenarioReleases.forEach(release => {
      const quarter = getQuarter(release.startSprint)
      if (!grouped.has(quarter)) {
        grouped.set(quarter, [])
      }
      grouped.get(quarter)!.push(release)
    })

    grouped.forEach(quarterReleases => {
      quarterReleases.sort((a, b) => a.startSprint - b.startSprint)
    })

    return grouped
  }, [scenarioReleases])

  const getMilestoneGroupsForRelease = useCallback(
    (release: Release, milestoneIds: string[]) =>
      computeMilestoneGroupsForRelease(
        release,
        milestoneIds,
        features,
        placementMap,
        scenarioReleases,
        milestoneMap,
        projectMap,
        hiddenProjectIds,
        currentScenarioFeatureMilestoneOverrideMap,
        currentScenarioFeatureStabilizationOverrideMap,
      ),
    [
      features,
      placementMap,
      scenarioReleases,
      milestoneMap,
      projectMap,
      hiddenProjectIds,
      currentScenarioFeatureMilestoneOverrideMap,
      currentScenarioFeatureStabilizationOverrideMap,
    ],
  )

  // Get quarters to display (show 8 quarters = 2 years)
  const quarters = useMemo(() => {
    const result = []
    for (let i = 1; i <= 8; i++) {
      result.push(i)
    }
    return result
  }, [])

  const handleAddRow = () => {
    setEditingRow(null)
    setIsRowModalOpen(true)
  }

  const handleEditRow = (row: OverviewRow) => {
    setEditingRow(row)
    setIsRowModalOpen(true)
  }

  if (!currentScenarioId) {
    return (
      <div className="h-full flex items-center justify-center text-gray-500">
        Select a scenario to view the overview
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex h-[54px] items-center justify-between gap-4 px-6 border-b border-gray-200 bg-white">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <span className="text-sm font-medium text-gray-700 whitespace-nowrap">Project Filters:</span>
          
          {/* Project Filter Bubbles */}
          {projects.length > 0 && (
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
          )}
        </div>
        <div className="flex items-center gap-4 text-sm text-gray-500">
          <div className="flex items-center gap-2" data-testid="baseline-label">
            <span className="text-sm text-gray-500">Baseline:</span>
            <span className="text-sm font-medium text-gray-900 max-w-[min(24rem,calc(100vw-12rem))] truncate">
              {baselineScenario?.name ?? '—'}
            </span>
            <span className="text-xs text-gray-400">(default scenario)</span>
          </div>

          <button
            onClick={handleAddRow}
            className="flex h-[30px] items-center gap-1 px-3 text-sm font-medium leading-5 text-white bg-primary-600 hover:bg-primary-700 rounded-lg"
          >
            <PlusIcon className="w-4 h-4" />
            Add Row
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        <div className="min-w-max">
          {/* Quarter Headers */}
          <div className="flex border-b-2 border-gray-300 sticky top-0 bg-white z-20">
            <div className="w-48 flex-shrink-0 px-4 py-3 bg-gray-50 border-r border-gray-200 sticky left-0 z-30">
              <span className="text-sm font-medium text-gray-600">Section</span>
            </div>
            {quarters.map(quarter => {
              const displayQ = getDisplayQuarter(quarter)
              const year = getYearForQuarter(quarter)
              return (
                <div
                  key={quarter}
                  className="w-72 flex-shrink-0 px-4 py-3 bg-gray-100 border-r border-gray-200 last:border-r-0"
                >
                  <h3 className="text-sm font-semibold text-gray-800">
                    Q{displayQ} {year}
                  </h3>
                </div>
              )
            })}
          </div>

          {/* Custom Rows */}
          {overviewRows.length > 0 ? (
            overviewRows.map(row => {
              const rowMilestoneIds: string[] = JSON.parse(row.milestoneIds || '[]')
              
              return (
                <div key={row.id} className="flex border-b border-gray-200">
                  {/* Row Label */}
                  <div 
                    className="w-48 flex-shrink-0 px-4 py-3 border-r border-gray-200 flex items-start justify-between sticky left-0 z-10"
                    style={{ backgroundColor: `${row.color}15` }}
                  >
                    <div className="flex items-center gap-2">
                      <div 
                        className="w-3 h-3 rounded-full flex-shrink-0"
                        style={{ backgroundColor: row.color }}
                      />
                      <span className="font-medium text-gray-800 text-sm">{row.title}</span>
                    </div>
                    <button
                      onClick={() => handleEditRow(row)}
                      className="p-1 text-gray-400 hover:text-gray-600 rounded"
                    >
                      <Cog6ToothIcon className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Quarter Columns */}
                  {quarters.map(quarter => {
                    const quarterReleases = releasesByQuarter.get(quarter) || []
                    
                    return (
                      <div
                        key={quarter}
                        className="w-72 flex-shrink-0 border-r border-gray-200 last:border-r-0 p-2 min-h-[100px]"
                        style={{ backgroundColor: quarter % 2 === 0 ? '#f9fafb' : 'white' }}
                      >
                        {quarterReleases.map(release => {
                          const milestoneGroups = getMilestoneGroupsForRelease(release, rowMilestoneIds)
                          if (milestoneGroups.length === 0) return null

                          const baselineRelease = baselineReleaseById.get(release.id)
                          const releaseWeekDiff =
                            baselineRelease != null &&
                            baselineScenarioId != null &&
                            currentScenarioId !== baselineScenarioId
                              ? (release.endSprint - baselineRelease.endSprint) * 2
                              : 0
                          const showReleaseWeekDiff = releaseWeekDiff !== 0

                          return (
                            <div key={release.id} className="mb-3 last:mb-0" data-testid={`overview-release-${release.id}`}>
                              {/* Release Header — pr matches milestone card border (2) + inner p-2 (8) so week badge lines up with Q badges */}
                              <div className="mb-1.5 flex items-center justify-between gap-1.5 pr-2.5">
                                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                                  <div
                                    className="w-2 h-2 flex-shrink-0 rounded-full"
                                    style={{ backgroundColor: release.color }}
                                  />
                                  <span className="text-xs font-semibold text-gray-700">
                                    {release.name}{' '}
                                    <span className="font-normal italic text-gray-500">
                                      ({formatReleaseEndDate(release.endSprint)})
                                    </span>
                                  </span>
                                </div>
                                {showReleaseWeekDiff && (
                                  <span
                                    data-testid="overview-release-week-diff"
                                    className={`inline-flex min-w-[2.25rem] flex-shrink-0 items-center justify-center gap-0.5 rounded-sm px-1.5 py-0.5 text-[9px] font-bold tabular-nums text-white ${
                                      releaseWeekDiff < 0 ? 'bg-emerald-500' : 'bg-red-500'
                                    }`}
                                    title={`Release end: ${Math.abs(releaseWeekDiff)} week${
                                      Math.abs(releaseWeekDiff) !== 1 ? 's' : ''
                                    } ${releaseWeekDiff < 0 ? 'earlier' : 'later'} than ${
                                      baselineScenario?.name || 'baseline'
                                    }`}
                                  >
                                    {releaseWeekDiff < 0 ? (
                                      <ArrowLeftIcon className="h-2.5 w-2.5 stroke-2" />
                                    ) : (
                                      <ArrowRightIcon className="h-2.5 w-2.5 stroke-2" />
                                    )}
                                    {Math.abs(releaseWeekDiff)}w
                                  </span>
                                )}
                              </div>

                              {/* Milestone Groups */}
                              <div className="space-y-2 ml-3.5">
                                {milestoneGroups.map(({ milestone, project, features: groupFeatures }) => {
                                  const isNoMilestone = !milestone
                                  const projectColor = project?.color || '#6b7280' // gray fallback
                                  const backgroundColor = lightenColor(projectColor, 85)
                                  const borderColor = projectColor

                                  const currentGroupEndSprint = maxGroupCompletionEndSprint(
                                    groupFeatures,
                                    placementMap
                                  )

                                  const groupKey = `${milestone?.id ?? 'no-milestone'}:${project?.id ?? 'null'}`
                                  const groupSignals = milestoneGroupSignals.get(groupKey) ?? []
                                  const primaryGroupSignal = primaryRoadmapSignal(groupSignals)
                                  const baselineGroupFeatures =
                                    baselineFeaturesByGroupKey.get(groupKey) ?? []
                                  const baselineGroupEndSprint = maxGroupCompletionEndSprint(
                                    baselineGroupFeatures,
                                    baselinePlacementMap
                                  )
                                  const groupQuarterDiff =
                                    !isNoMilestone &&
                                    currentGroupEndSprint != null &&
                                    baselineGroupEndSprint != null
                                      ? getMilestoneGroupQuarterDiff(
                                          currentGroupEndSprint,
                                          baselineGroupEndSprint,
                                          scenarioReleases,
                                          baselineScenarioReleases,
                                          SPRINTS_PER_QUARTER
                                        )
                                      : null

                                  return (
                                    <div
                                      key={`${milestone?.id || 'no-milestone'}-${project?.id || 'null'}`}
                                      className="rounded-md overflow-hidden"
                                      data-testid={`overview-group-${release.id}-${milestone?.id || 'no-milestone'}-${project?.id || 'null'}`}
                                      style={getRoadmapSignalCardBorderStyle(groupSignals, borderColor)}
                                    >
                                      {primaryGroupSignal && (
                                        <RoadmapSignalCardChrome
                                          signals={groupSignals}
                                          variant="milestone"
                                          size="md"
                                          backgroundColor={backgroundColor}
                                          dataTestId="overview-group-late-warning"
                                        />
                                      )}
                                      <div
                                        className="p-2"
                                        style={{ backgroundColor: backgroundColor }}
                                      >
                                      {/* Header: chips left, same quarter badge as feature rows (right) */}
                                      <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] text-gray-600">
                                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                                          {project && (
                                            <ProjectChip name={project.name} color={projectColor} />
                                          )}
                                          {milestone && (
                                            <MilestoneChip name={milestone.name} />
                                          )}
                                        </div>
                                        <div className="flex flex-shrink-0 items-center gap-0.5">
                                          {/* Reserved column so warnings align whether or not the Q badge is present */}
                                          <span className="inline-flex min-w-[2.25rem] flex-shrink-0 justify-end">
                                            {groupQuarterDiff !== null && (
                                              <span
                                                data-testid="overview-group-quarter-diff"
                                                className={`inline-flex min-w-[2.25rem] items-center justify-center gap-0.5 text-[9px] font-bold tabular-nums px-1.5 py-0.5 rounded-sm ${
                                                  groupQuarterDiff < 0
                                                    ? 'bg-emerald-500 text-white'
                                                    : 'bg-red-500 text-white'
                                                }`}
                                                title={`Group completion: ${Math.abs(groupQuarterDiff)} quarter${Math.abs(groupQuarterDiff) !== 1 ? 's' : ''} ${groupQuarterDiff < 0 ? 'earlier' : 'later'} than ${baselineScenario?.name || 'baseline'}`}
                                              >
                                                {groupQuarterDiff < 0 ? (
                                                  <ArrowLeftIcon className="w-2.5 h-2.5 stroke-2" />
                                                ) : (
                                                  <ArrowRightIcon className="w-2.5 h-2.5 stroke-2" />
                                                )}
                                                {Math.abs(groupQuarterDiff)}Q
                                              </span>
                                            )}
                                          </span>
                                        </div>
                                      </div>
                                      <ul className="space-y-0.5">
                                        {groupFeatures.map(feature => {
                                          const currentP = placementMap.get(feature.id)
                                          const baselineP = baselinePlacementMap.get(feature.id)
                                          const quarterDiff = getFeatureQuarterDiff(
                                            feature,
                                            currentP,
                                            baselineP,
                                            scenarioReleases,
                                            baselineScenarioReleases,
                                            SPRINTS_PER_QUARTER
                                          )
                                          const baselineEff = effectiveFeatureMilestoneId(
                                            feature,
                                            baselineP,
                                            baselineScenarioFeatureMilestoneOverrideMap.get(feature.id)
                                          )
                                          const currentEff = effectiveFeatureMilestoneId(
                                            feature,
                                            currentP,
                                            currentScenarioFeatureMilestoneOverrideMap.get(feature.id)
                                          )
                                          const showMilestoneAddedIndicator =
                                            milestone != null &&
                                            baselineEff !== currentEff &&
                                            currentEff === milestone.id

                                          return (
                                            <li
                                              key={feature.id}
                                              className="flex items-center gap-1 text-[10px] text-gray-600"
                                              title={feature.title}
                                            >
                                              <span className="flex min-w-0 flex-1 items-center gap-1">
                                                {showMilestoneAddedIndicator ? (
                                                  <span
                                                    className="inline-flex flex-shrink-0"
                                                    title={`Milestone differs from ${baselineScenario?.name ?? 'baseline'} — now on ${milestone.name} in this scenario`}
                                                  >
                                                    <PlusIcon className="h-3 w-3 text-emerald-600" aria-hidden />
                                                  </span>
                                                ) : (
                                                  <span className="w-3 flex-shrink-0 text-center text-gray-400" aria-hidden>
                                                    •
                                                  </span>
                                                )}
                                                <span className="truncate">{feature.title}</span>
                                              </span>
                                              {quarterDiff !== null && (
                                                <span 
                                                  className={`inline-flex min-w-[2.25rem] items-center justify-center gap-0.5 text-[9px] font-bold tabular-nums px-1.5 py-0.5 rounded-sm flex-shrink-0 ${
                                                    quarterDiff < 0 
                                                      ? 'bg-emerald-500 text-white' 
                                                      : 'bg-red-500 text-white'
                                                  }`}
                                                  title={`${Math.abs(quarterDiff)} quarter${Math.abs(quarterDiff) !== 1 ? 's' : ''} ${quarterDiff < 0 ? 'earlier' : 'later'} than ${baselineScenario?.name || 'baseline'}`}
                                                >
                                                  {quarterDiff < 0 ? (
                                                    <ArrowLeftIcon className="w-2.5 h-2.5 stroke-2" />
                                                  ) : (
                                                    <ArrowRightIcon className="w-2.5 h-2.5 stroke-2" />
                                                  )}
                                                  {Math.abs(quarterDiff)}Q
                                                </span>
                                              )}
                                            </li>
                                          )
                                        })}
                                      </ul>
                                      </div>
                                    </div>
                                  )
                                })}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )
                  })}
                </div>
              )
            })
          ) : (
            <div className="flex border-b border-gray-200">
              <div className="w-48 flex-shrink-0 px-4 py-8 border-r border-gray-200 bg-gray-50 sticky left-0 z-10">
                <p className="text-sm text-gray-400 italic">No rows configured</p>
              </div>
              <div className="flex-1 px-4 py-8">
                <p className="text-sm text-gray-400">
                  Click "Add Row" to create custom sections and assign milestones to each.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row Edit Modal */}
      <RowEditModal
        isOpen={isRowModalOpen}
        onClose={() => setIsRowModalOpen(false)}
        row={editingRow}
        milestones={milestones}
      />
    </div>
  )
}

// Row Edit Modal Component
interface RowEditModalProps {
  isOpen: boolean
  onClose: () => void
  row: OverviewRow | null
  milestones: Milestone[]
}

function RowEditModal({ isOpen, onClose, row, milestones }: RowEditModalProps) {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState('')
  const [color, setColor] = useState('#6366f1')
  const [selectedMilestoneIds, setSelectedMilestoneIds] = useState<string[]>([])

  // Reset form when modal opens
  useState(() => {
    if (isOpen) {
      if (row) {
        setTitle(row.title)
        setColor(row.color)
        setSelectedMilestoneIds(JSON.parse(row.milestoneIds || '[]'))
      } else {
        setTitle('')
        setColor('#6366f1')
        setSelectedMilestoneIds([])
      }
    }
  })

  // Update form when row changes
  useMemo(() => {
    if (isOpen) {
      if (row) {
        setTitle(row.title)
        setColor(row.color)
        setSelectedMilestoneIds(JSON.parse(row.milestoneIds || '[]'))
      } else {
        setTitle('')
        setColor('#6366f1')
        setSelectedMilestoneIds([])
      }
    }
  }, [isOpen, row])

  const createMutation = useMutation({
    mutationFn: () => overviewRowsApi.create({ title, milestoneIds: selectedMilestoneIds, color }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['overviewRows'] })
      onClose()
    },
  })

  const updateMutation = useMutation({
    mutationFn: () => overviewRowsApi.update(row!.id, { title, milestoneIds: selectedMilestoneIds, color }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['overviewRows'] })
      onClose()
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => overviewRowsApi.delete(row!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['overviewRows'] })
      onClose()
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (row) {
      updateMutation.mutate()
    } else {
      createMutation.mutate()
    }
  }

  const toggleMilestone = (milestoneId: string) => {
    setSelectedMilestoneIds(prev =>
      prev.includes(milestoneId)
        ? prev.filter(id => id !== milestoneId)
        : [...prev, milestoneId]
    )
  }

  const PRESET_COLORS = [
    '#ef4444', '#f97316', '#eab308', '#22c55e', '#10b981',
    '#14b8a6', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6',
    '#a855f7', '#d946ef', '#ec4899', '#f43f5e',
  ]

  return (
    <Dialog open={isOpen} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <Dialog.Panel className="mx-auto max-w-md w-full rounded-xl bg-white p-6 shadow-xl">
          <Dialog.Title className="text-lg font-medium text-gray-900 mb-4">
            {row ? 'Edit Row' : 'Add Row'}
          </Dialog.Title>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Row Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="e.g., Product Launch, Beta Features"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Color
              </label>
              <div className="flex flex-wrap gap-2">
                {PRESET_COLORS.map(c => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`w-6 h-6 rounded-full border-2 ${color === c ? 'border-gray-800' : 'border-transparent'}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Milestones
              </label>
              <div className="max-h-48 overflow-y-auto border border-gray-200 rounded-lg p-2 space-y-1">
                {/* No Milestone option */}
                <label
                  className="flex items-center gap-2 p-2 hover:bg-gray-50 rounded cursor-pointer border-b border-gray-100 mb-1"
                >
                  <input
                    type="checkbox"
                    checked={selectedMilestoneIds.includes(PLACEMENT_NO_MILESTONE_SENTINEL)}
                    onChange={() => toggleMilestone(PLACEMENT_NO_MILESTONE_SENTINEL)}
                    className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                  />
                  <div className="w-2.5 h-2.5 rounded-full bg-gray-400" />
                  <span className="text-sm text-gray-700 italic">No Milestone</span>
                </label>
                
                {/* Regular milestones */}
                {milestones.map(milestone => (
                  <label
                    key={milestone.id}
                    className="flex items-center gap-2 p-2 hover:bg-gray-50 rounded cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedMilestoneIds.includes(milestone.id)}
                      onChange={() => toggleMilestone(milestone.id)}
                      className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                    />
                    <span className="text-sm text-gray-700">{milestone.name}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-between pt-4">
              <div>
                {row && (
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm('Delete this row?')) {
                        deleteMutation.mutate()
                      }
                    }}
                    disabled={deleteMutation.isPending}
                    className="px-3 py-2 text-sm font-medium text-red-600 hover:text-red-700"
                  >
                    Delete
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending || !title}
                  className="px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg disabled:opacity-50"
                >
                  {row ? 'Save' : 'Create'}
                </button>
              </div>
            </div>
          </form>
        </Dialog.Panel>
      </div>
    </Dialog>
  )
}
