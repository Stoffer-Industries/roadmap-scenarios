import React, { Fragment, useState, useEffect, useMemo } from 'react'
import { Listbox, Transition, Dialog } from '@headlessui/react'
import { useLocation } from 'react-router-dom'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  XMarkIcon,
  ChevronUpDownIcon,
  CheckIcon,
  PlusIcon,
  Bars3Icon,
  SparklesIcon,
  Cog6ToothIcon,
  TrashIcon,
  DocumentDuplicateIcon,
} from '@heroicons/react/24/outline'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { scenariosApi, projectsApi, featuresApi, milestonesApi } from '../../api'
import { useScenarioCalendarReleases } from '../../hooks/useScenarioCalendarReleases'
import { ProjectChip, MilestoneChip } from './ProjectMilestoneChips'
import { useAppStore } from '../../store'
import type { Feature, Milestone, Project, Scenario } from '../../types'
import {
  getFeatureQuarterDiff,
  buildScenarioApproveChanges,
  getMilestoneGroupQuarterDiff,
  mergeScenarioDiffFeatures,
  SPRINTS_PER_QUARTER,
  type ScenarioApproveChange,
} from '../../utils/featureQuarterDiff'
import { effectiveFeatureMilestoneId } from '../../utils/placementCost'
import {
  computeMilestoneGroupsForRelease,
  maxGroupCompletionEndSprint,
} from '../../utils/overviewReleaseMilestoneGroups'
import { PLACEMENT_NO_MILESTONE_SENTINEL } from '../../constants/placementMilestone'
import clsx from 'clsx'

type ApproveBucketFeature = {
  feature: Feature
  marker: '+' | '-' | null
  quarterDiff: number | null
}

type ApproveMilestoneBucket = {
  sortIndex: number
  sortLabel: string
  deliverySprint: number | null
  project: Project | null
  milestone: Milestone | null
  quarterDiff: number | null
  removed: boolean
  features: ApproveBucketFeature[]
}

function milestoneProjectBucketKey(projectId: string | null, milestoneId: string | null): string {
  return `${projectId ?? 'null'}:${milestoneId ?? 'null'}`
}

function columnForQuarterDiff(diff: number): 'earlier' | 'later' | null {
  if (diff < 0) return 'earlier'
  if (diff > 0) return 'later'
  return null
}

function columnForMilestoneDiff(
  baselineMilestoneId: string | null,
  currentMilestoneId: string | null,
  milestoneOrderById: Map<string, number>
): 'earlier' | 'later' | null {
  if (baselineMilestoneId === currentMilestoneId) return null
  if (baselineMilestoneId == null) return 'earlier'
  if (currentMilestoneId == null) return 'later'

  const baselineIndex = milestoneOrderById.get(baselineMilestoneId)
  const currentIndex = milestoneOrderById.get(currentMilestoneId)
  if (baselineIndex == null || currentIndex == null) return null
  if (currentIndex < baselineIndex) return 'earlier'
  if (currentIndex > baselineIndex) return 'later'
  return null
}

function ApproveQuarterBadge({ quarterDiff }: { quarterDiff: number }) {
  const earlier = quarterDiff < 0
  return (
    <span
      className={clsx(
        'inline-flex min-w-[2.25rem] items-center justify-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-sm flex-shrink-0 tabular-nums',
        earlier ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'
      )}
      title={`${Math.abs(quarterDiff)} quarter${Math.abs(quarterDiff) !== 1 ? 's' : ''} ${earlier ? 'earlier' : 'later'} than previous default`}
    >
      {earlier ? (
        <ArrowLeftIcon className="w-2.5 h-2.5 stroke-2" />
      ) : (
        <ArrowRightIcon className="w-2.5 h-2.5 stroke-2" />
      )}
      {Math.abs(quarterDiff)}Q
    </span>
  )
}

function ApproveBucketFeatureLine({
  feature,
  marker,
  quarterDiff,
}: ApproveBucketFeature) {
  return (
    <li className="min-w-0 border-b border-gray-50 pb-1 last:border-0 last:pb-0">
      <div className="flex items-start justify-between gap-1">
        <span className="flex min-w-0 items-start gap-1">
          <span
            className={clsx(
              'w-3 flex-shrink-0 text-center font-semibold',
              marker === '+'
                ? 'text-emerald-600'
                : marker === '-'
                  ? 'text-red-600'
                  : 'text-gray-400'
            )}
            aria-hidden
          >
            {marker ?? '•'}
          </span>
          <span className="font-medium text-gray-800 truncate">{feature.title}</span>
        </span>
        {quarterDiff !== null && <ApproveQuarterBadge quarterDiff={quarterDiff} />}
      </div>
    </li>
  )
}

function ApproveMilestoneBucketCard({
  project,
  milestone,
  quarterDiff,
  removed,
  features,
}: {
  project: Project | null
  milestone: Milestone | null
  quarterDiff: number | null
  removed: boolean
  features: ApproveBucketFeature[]
}) {
  const visibleFeatures =
    milestone == null
      ? features.filter(
          f => f.quarterDiff !== null || f.marker === '+' || f.marker === '-'
        )
      : features

  if (milestone == null && visibleFeatures.length === 0 && !removed) {
    return null
  }

  return (
    <li className="min-w-0 border-b border-gray-50 pb-1 last:border-0 last:pb-0">
      <div className="rounded border border-gray-200 bg-gray-50 px-2 py-1.5">
        <div className="mb-1 flex items-start justify-between gap-1">
          <div className="flex flex-wrap items-center gap-1 min-w-0">
            {project && (
              <ProjectChip
                name={project.name}
                color={project.color || '#6b7280'}
              />
            )}
            {milestone && (
              <MilestoneChip name={milestone.name} />
            )}
          </div>
          {removed ? (
            <span
              className="inline-flex min-w-[2.25rem] items-center justify-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-sm flex-shrink-0 tabular-nums bg-red-500 text-white"
              title="No longer delivered in the approved scenario"
            >
              <XMarkIcon className="w-2.5 h-2.5 stroke-2" />
            </span>
          ) : (
            milestone != null &&
            quarterDiff !== null && <ApproveQuarterBadge quarterDiff={quarterDiff} />
          )}
        </div>
        <ul className="space-y-0.5">
          {visibleFeatures.map(({ feature, marker, quarterDiff: featureQuarterDiff }) => (
            <ApproveBucketFeatureLine
              key={feature.id}
              feature={feature}
              marker={marker}
              quarterDiff={featureQuarterDiff}
            />
          ))}
        </ul>
      </div>
    </li>
  )
}

export default function ScenarioSelector() {
  const { pathname } = useLocation()
  const queryClient = useQueryClient()
  const { currentScenarioId, setCurrentScenarioId } = useAppStore()
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false)
  const [isApproveModalOpen, setIsApproveModalOpen] = useState(false)
  const [approveComments, setApproveComments] = useState('')
  const [promoteError, setPromoteError] = useState<string | null>(null)
  const [deleteConfirmScenario, setDeleteConfirmScenario] = useState<Scenario | null>(null)

  const { data: scenarios = [] } = useQuery({
    queryKey: ['scenarios'],
    queryFn: scenariosApi.list,
  })

  const defaultScenario = useMemo(
    () => scenarios.find(s => s.isDefault) ?? null,
    [scenarios]
  )

  const { data: approveCandidatePlacements = [] } = useQuery({
    queryKey: ['placements', currentScenarioId],
    queryFn: () => scenariosApi.getPlacements(currentScenarioId!),
    enabled: isApproveModalOpen && !!currentScenarioId,
  })

  const { data: approveBaselinePlacements = [] } = useQuery({
    queryKey: ['placements', defaultScenario?.id],
    queryFn: () => scenariosApi.getPlacements(defaultScenario!.id),
    enabled: isApproveModalOpen && !!defaultScenario?.id,
  })

  const { data: approveCandidateFeatureMilestoneOverrides = [] } = useQuery({
    queryKey: ['featureMilestoneOverrides', currentScenarioId],
    queryFn: () => scenariosApi.getFeatureMilestoneOverrides(currentScenarioId!),
    enabled: isApproveModalOpen && !!currentScenarioId,
  })

  const { data: approveBaselineFeatureMilestoneOverrides = [] } = useQuery({
    queryKey: ['featureMilestoneOverrides', defaultScenario?.id],
    queryFn: () => scenariosApi.getFeatureMilestoneOverrides(defaultScenario!.id),
    enabled: isApproveModalOpen && !!defaultScenario?.id,
  })

  const { data: approveCandidateFeatureStabilizationOverrides = [] } = useQuery({
    queryKey: ['featureStabilizationOverrides', currentScenarioId],
    queryFn: () => scenariosApi.getFeatureStabilizationOverrides(currentScenarioId!),
    enabled: isApproveModalOpen && !!currentScenarioId,
  })

  const { data: approveBaselineFeatureStabilizationOverrides = [] } = useQuery({
    queryKey: ['featureStabilizationOverrides', defaultScenario?.id],
    queryFn: () => scenariosApi.getFeatureStabilizationOverrides(defaultScenario!.id),
    enabled: isApproveModalOpen && !!defaultScenario?.id,
  })

  const { data: approveFeatures = [] } = useQuery({
    queryKey: ['features'],
    queryFn: () => featuresApi.list(),
    enabled: isApproveModalOpen,
  })

  const { data: approveProjects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: projectsApi.list,
    enabled: isApproveModalOpen,
  })

  const { data: approveMilestones = [] } = useQuery({
    queryKey: ['milestones'],
    queryFn: milestonesApi.list,
    enabled: isApproveModalOpen,
  })

  const { scenarioReleases: approveScenarioReleases } = useScenarioCalendarReleases(
    isApproveModalOpen ? currentScenarioId : null
  )
  const { scenarioReleases: approveBaselineScenarioReleases } = useScenarioCalendarReleases(
    isApproveModalOpen ? (defaultScenario?.id ?? null) : null
  )

  const approveFeaturesForDiff = useMemo(
    () =>
      mergeScenarioDiffFeatures(
        approveFeatures,
        approveCandidatePlacements,
        approveBaselinePlacements
      ),
    [approveFeatures, approveCandidatePlacements, approveBaselinePlacements]
  )

  const approveChanges = useMemo(() => {
    if (!isApproveModalOpen) return []
    const currentMap = new Map(
      approveCandidatePlacements.map(p => [p.featureId, p])
    )
    const baselineMap = new Map(
      approveBaselinePlacements.map(p => [p.featureId, p])
    )
    const currentFeatureMilestoneOverrideMap = new Map(
      approveCandidateFeatureMilestoneOverrides.map(override => [
        override.featureId,
        { milestoneIdOverride: override.milestoneIdOverride },
      ])
    )
    const baselineFeatureMilestoneOverrideMap = new Map(
      approveBaselineFeatureMilestoneOverrides.map(override => [
        override.featureId,
        { milestoneIdOverride: override.milestoneIdOverride },
      ])
    )
    return buildScenarioApproveChanges(
      approveFeaturesForDiff,
      currentMap,
      baselineMap,
      approveScenarioReleases,
      approveBaselineScenarioReleases,
      SPRINTS_PER_QUARTER,
      currentFeatureMilestoneOverrideMap,
      baselineFeatureMilestoneOverrideMap
    )
  }, [
    isApproveModalOpen,
    approveCandidatePlacements,
    approveBaselinePlacements,
    approveCandidateFeatureMilestoneOverrides,
    approveBaselineFeatureMilestoneOverrides,
    approveFeaturesForDiff,
    approveScenarioReleases,
    approveBaselineScenarioReleases,
  ])

  const { approveEarlierBuckets, approveLaterBuckets, approvePlacement } = useMemo(() => {
    const currentById = new Map(approveCandidatePlacements.map(p => [p.featureId, p]))
    const baselineById = new Map(approveBaselinePlacements.map(p => [p.featureId, p]))
    const currentFeatureMilestoneOverrideById = new Map(
      approveCandidateFeatureMilestoneOverrides.map(override => [
        override.featureId,
        { milestoneIdOverride: override.milestoneIdOverride },
      ])
    )
    const baselineFeatureMilestoneOverrideById = new Map(
      approveBaselineFeatureMilestoneOverrides.map(override => [
        override.featureId,
        { milestoneIdOverride: override.milestoneIdOverride },
      ])
    )
    const currentFeatureStabilizationOverrideById = new Map(
      approveCandidateFeatureStabilizationOverrides.map(override => [
        override.featureId,
        { allowStabilizationDelivery: override.allowStabilizationDelivery },
      ])
    )
    const baselineFeatureStabilizationOverrideById = new Map(
      approveBaselineFeatureStabilizationOverrides.map(override => [
        override.featureId,
        { allowStabilizationDelivery: override.allowStabilizationDelivery },
      ])
    )
    const milestoneMap = new Map(approveMilestones.map(m => [m.id, m]))
    const milestoneOrderById = new Map(approveMilestones.map((m, index) => [m.id, index]))
    const projectMap = new Map(approveProjects.map(p => [p.id, p]))
    const allMilestoneIds = [PLACEMENT_NO_MILESTONE_SENTINEL, ...approveMilestones.map(m => m.id)]
    const currentGroupFeatures = new Map<string, Feature[]>()
    const baselineGroupFeatures = new Map<string, Feature[]>()
    const currentAssignedGroupFeatures = new Map<string, Feature[]>()
    const baselineAssignedGroupFeatures = new Map<string, Feature[]>()
    const currentDeliveredKeys = new Set<string>()
    const baselineDeliveredKeys = new Set<string>()

    const placementRows: ScenarioApproveChange[] = []
    const quarterDiffByFeatureId = new Map<string, number | null>()
    for (const row of approveChanges) {
      if (row.kind === 'added' || row.kind === 'removed') {
        placementRows.push(row)
      } else if (row.kind === 'quarter') {
        quarterDiffByFeatureId.set(row.feature.id, row.diff)
      }
    }

    approveFeaturesForDiff.forEach(feature => {
      const currentPlacement = currentById.get(feature.id)
      const currentMilestoneId = effectiveFeatureMilestoneId(
        feature,
        currentPlacement,
        currentFeatureMilestoneOverrideById.get(feature.id)
      )
      const currentAssignedKey = milestoneProjectBucketKey(feature.projectId, currentMilestoneId)
      if (!currentAssignedGroupFeatures.has(currentAssignedKey)) currentAssignedGroupFeatures.set(currentAssignedKey, [])
      currentAssignedGroupFeatures.get(currentAssignedKey)!.push(feature)

      if (currentPlacement) {
        const currentKey = milestoneProjectBucketKey(feature.projectId, currentMilestoneId)
        if (!currentGroupFeatures.has(currentKey)) currentGroupFeatures.set(currentKey, [])
        currentGroupFeatures.get(currentKey)!.push(feature)
      }

      const baselinePlacement = baselineById.get(feature.id)
      const baselineMilestoneId = effectiveFeatureMilestoneId(
        feature,
        baselinePlacement,
        baselineFeatureMilestoneOverrideById.get(feature.id)
      )
      const baselineAssignedKey = milestoneProjectBucketKey(feature.projectId, baselineMilestoneId)
      if (!baselineAssignedGroupFeatures.has(baselineAssignedKey)) baselineAssignedGroupFeatures.set(baselineAssignedKey, [])
      baselineAssignedGroupFeatures.get(baselineAssignedKey)!.push(feature)

      if (baselinePlacement) {
        const baselineKey = milestoneProjectBucketKey(feature.projectId, baselineMilestoneId)
        if (!baselineGroupFeatures.has(baselineKey)) baselineGroupFeatures.set(baselineKey, [])
        baselineGroupFeatures.get(baselineKey)!.push(feature)
      }
    })

    const preferredBucketColumnByKey = new Map<string, 'earlier' | 'later'>()
    const preferredBucketColumnPriorityByKey = new Map<string, number>()
    const setPreferredBucketColumn = (
      key: string,
      column: 'earlier' | 'later',
      priority: number
    ) => {
      const existingPriority = preferredBucketColumnPriorityByKey.get(key) ?? -1
      if (priority >= existingPriority) {
        preferredBucketColumnByKey.set(key, column)
        preferredBucketColumnPriorityByKey.set(key, priority)
      }
    }

    approveFeaturesForDiff.forEach(feature => {
      const currentPlacement = currentById.get(feature.id)
      const baselinePlacement = baselineById.get(feature.id)
      const currentMilestoneId = effectiveFeatureMilestoneId(
        feature,
        currentPlacement,
        currentFeatureMilestoneOverrideById.get(feature.id)
      )
      const baselineMilestoneId = effectiveFeatureMilestoneId(
        feature,
        baselinePlacement,
        baselineFeatureMilestoneOverrideById.get(feature.id)
      )

      if (currentPlacement && !baselinePlacement) {
        setPreferredBucketColumn(
          milestoneProjectBucketKey(feature.projectId, currentMilestoneId),
          'earlier',
          1
        )
        return
      }

      if (!currentPlacement && baselinePlacement) {
        setPreferredBucketColumn(
          milestoneProjectBucketKey(feature.projectId, baselineMilestoneId),
          'later',
          1
        )
        return
      }

      if (!currentPlacement || !baselinePlacement || currentMilestoneId === baselineMilestoneId) return

      const milestoneCol = columnForMilestoneDiff(
        baselineMilestoneId,
        currentMilestoneId,
        milestoneOrderById
      )
      if (currentMilestoneId != null && milestoneCol) {
        setPreferredBucketColumn(
          milestoneProjectBucketKey(feature.projectId, currentMilestoneId),
          milestoneCol,
          2
        )
      }
      if (baselineMilestoneId != null && currentMilestoneId == null) {
        setPreferredBucketColumn(
          milestoneProjectBucketKey(feature.projectId, baselineMilestoneId),
          'later',
          2
        )
      }
    })

    approveScenarioReleases.forEach(release => {
      const groups = computeMilestoneGroupsForRelease(
        release,
        allMilestoneIds,
        approveFeaturesForDiff,
        currentById,
        approveScenarioReleases,
        milestoneMap,
        projectMap,
        new Set(),
        currentFeatureMilestoneOverrideById as Map<string, { milestoneIdOverride: string }>,
        currentFeatureStabilizationOverrideById,
      )
      groups.forEach(group => {
        currentDeliveredKeys.add(
          milestoneProjectBucketKey(group.project?.id ?? null, group.milestone?.id ?? null)
        )
      })
    })

    approveBaselineScenarioReleases.forEach(release => {
      const groups = computeMilestoneGroupsForRelease(
        release,
        allMilestoneIds,
        approveFeaturesForDiff,
        baselineById,
        approveBaselineScenarioReleases,
        milestoneMap,
        projectMap,
        new Set(),
        baselineFeatureMilestoneOverrideById as Map<string, { milestoneIdOverride: string }>,
        baselineFeatureStabilizationOverrideById,
      )
      groups.forEach(group => {
        baselineDeliveredKeys.add(
          milestoneProjectBucketKey(group.project?.id ?? null, group.milestone?.id ?? null)
        )
      })
    })

    const earlierBucketsByKey = new Map<string, ApproveMilestoneBucket>()
    const laterBucketsByKey = new Map<string, ApproveMilestoneBucket>()

    const getBucket = (
      col: 'earlier' | 'later',
      sortIndex: number,
      feature: Feature,
      milestoneId: string | null
    ): ApproveMilestoneBucket => {
      const key = milestoneProjectBucketKey(feature.projectId, milestoneId)
      const project = feature.projectId ? projectMap.get(feature.projectId) ?? feature.project ?? null : null
      const milestone = milestoneId ? milestoneMap.get(milestoneId) ?? null : null
      const sortLabel = project?.name
        ? milestone
          ? `${project.name} ${milestone.name}`
          : project.name
        : milestone?.name ?? 'Unassigned'

      const currentFeaturesForKey = currentGroupFeatures.get(key) ?? []
      const baselineFeaturesForKey = baselineGroupFeatures.get(key) ?? []
      const currentGroupEndSprint = maxGroupCompletionEndSprint(currentFeaturesForKey, currentById)
      const baselineGroupEndSprint = maxGroupCompletionEndSprint(baselineFeaturesForKey, baselineById)
      const groupQuarterDiffRaw =
        currentGroupEndSprint != null && baselineGroupEndSprint != null
          ? getMilestoneGroupQuarterDiff(
              currentGroupEndSprint,
              baselineGroupEndSprint,
              approveScenarioReleases,
              approveBaselineScenarioReleases,
              SPRINTS_PER_QUARTER
            )
          : null
      const groupQuarterDiff = milestoneId ? groupQuarterDiffRaw : null

      const resolvedCol =
        (groupQuarterDiff != null ? columnForQuarterDiff(groupQuarterDiff) : null) ??
        preferredBucketColumnByKey.get(key) ??
        col
      const buckets = resolvedCol === 'earlier' ? earlierBucketsByKey : laterBucketsByKey
      const existing = buckets.get(key)
      if (existing) return existing

      const bucket: ApproveMilestoneBucket = {
        sortIndex,
        sortLabel,
        deliverySprint: currentGroupEndSprint,
        project,
        milestone,
        quarterDiff: groupQuarterDiff,
        removed: resolvedCol === 'later' && baselineDeliveredKeys.has(key) && !currentDeliveredKeys.has(key),
        features: [],
      }
      buckets.set(key, bucket)
      return bucket
    }

    const appendFeatureToBucket = (
      bucket: ApproveMilestoneBucket,
      feature: Feature,
      marker: '+' | '-' | null,
      quarterDiff: number | null
    ) => {
      const existing = bucket.features.find(x => x.feature.id === feature.id)
      if (existing) {
        existing.marker = existing.marker ?? marker
        existing.quarterDiff = existing.quarterDiff ?? quarterDiff
        return
      }
      bucket.features.push({ feature, marker, quarterDiff })
    }

    const bucketedPlacementFeatureIds = new Set<string>()

    approveFeaturesForDiff.forEach((feature, sortIndex) => {
      const currentPlacement = currentById.get(feature.id)
      const baselinePlacement = baselineById.get(feature.id)

      const currentMilestoneId = effectiveFeatureMilestoneId(
        feature,
        currentPlacement,
        currentFeatureMilestoneOverrideById.get(feature.id)
      )
      const baselineMilestoneId = effectiveFeatureMilestoneId(
        feature,
        baselinePlacement,
        baselineFeatureMilestoneOverrideById.get(feature.id)
      )

      if (currentPlacement && !baselinePlacement) {
        const addedBucket = getBucket('earlier', sortIndex, feature, currentMilestoneId)
        appendFeatureToBucket(addedBucket, feature, '+', null)
        bucketedPlacementFeatureIds.add(feature.id)
        return
      }

      if (!currentPlacement && baselinePlacement) {
        const removedBucket = getBucket('later', sortIndex, feature, baselineMilestoneId)
        appendFeatureToBucket(removedBucket, feature, '-', null)
        bucketedPlacementFeatureIds.add(feature.id)
        return
      }

      if (!currentPlacement || !baselinePlacement) return

      const quarterDiff =
        quarterDiffByFeatureId.get(feature.id) ??
        getFeatureQuarterDiff(
          feature,
          currentPlacement,
          baselinePlacement,
          approveScenarioReleases,
          approveBaselineScenarioReleases,
          SPRINTS_PER_QUARTER
        )

      if (currentMilestoneId !== baselineMilestoneId) {
        const milestoneCol =
          columnForMilestoneDiff(
            baselineMilestoneId,
            currentMilestoneId,
            milestoneOrderById
          ) ?? (quarterDiff != null ? columnForQuarterDiff(quarterDiff) : null) ?? 'earlier'

        if (currentMilestoneId != null) {
          const addedBucket = getBucket(milestoneCol, sortIndex, feature, currentMilestoneId)
          appendFeatureToBucket(addedBucket, feature, '+', quarterDiff)
        }

        if (baselineMilestoneId != null && currentMilestoneId == null) {
          const removedBucket = getBucket('later', sortIndex, feature, baselineMilestoneId)
          appendFeatureToBucket(removedBucket, feature, '-', null)
        }
        return
      }

      const col = quarterDiff != null ? columnForQuarterDiff(quarterDiff) : null
      if (!col) return

      const bucket = getBucket(col, sortIndex, feature, currentMilestoneId)
      appendFeatureToBucket(bucket, feature, null, quarterDiff)
    })

    let removedBucketSortIndex = 100000
    baselineDeliveredKeys.forEach((key) => {
      if (currentDeliveredKeys.has(key)) return
      const existing = laterBucketsByKey.get(key)
      if (existing) {
        existing.removed = true
        existing.quarterDiff = null
        existing.features = existing.features.map(item => ({ ...item, quarterDiff: null }))
        return
      }

      const baselineAssigned = baselineAssignedGroupFeatures.get(key) ?? []
      const currentAssigned = currentAssignedGroupFeatures.get(key) ?? []
      const representative = currentAssigned[0] ?? baselineAssigned[0]
      if (!representative) return

      const [, milestoneIdPart] = key.split(':')
      const milestoneId = milestoneIdPart === 'null' ? null : milestoneIdPart
      const bucket = getBucket('later', removedBucketSortIndex++, representative, milestoneId)
      bucket.removed = true
      bucket.quarterDiff = null

      const combinedFeatures = [...baselineAssigned, ...currentAssigned]
      const seen = new Set<string>()
      combinedFeatures.forEach(feature => {
        if (seen.has(feature.id)) return
        seen.add(feature.id)
        appendFeatureToBucket(bucket, feature, null, null)
      })
    })

    const byFeatureSort = (a: ApproveBucketFeature, b: ApproveBucketFeature) =>
      a.feature.title.localeCompare(b.feature.title)
    const bySort = (a: ApproveMilestoneBucket, b: ApproveMilestoneBucket) =>
      (a.deliverySprint ?? Number.MAX_SAFE_INTEGER) - (b.deliverySprint ?? Number.MAX_SAFE_INTEGER) ||
      a.sortIndex - b.sortIndex ||
      a.sortLabel.localeCompare(b.sortLabel)
    const mergedBucketFeatures = (bucket: ApproveMilestoneBucket): ApproveBucketFeature[] => {
      const key = milestoneProjectBucketKey(bucket.project?.id ?? null, bucket.milestone?.id ?? null)
      const allCurrentFeatures =
        bucket.quarterDiff != null || bucket.removed ? currentGroupFeatures.get(key) ?? [] : []
      const combined = [...bucket.features]
      const seen = new Set(combined.map(item => item.feature.id))

      allCurrentFeatures.forEach(feature => {
        if (seen.has(feature.id)) return
        seen.add(feature.id)
        combined.push({
          feature,
          marker: null,
          quarterDiff: quarterDiffByFeatureId.get(feature.id) ?? null,
        })
      })

      return combined.sort(byFeatureSort)
    }

    const earlierBuckets = [...earlierBucketsByKey.values()]
      .map(bucket => ({
        ...bucket,
        deliverySprint:
          bucket.deliverySprint ??
          maxGroupCompletionEndSprint(
            bucket.features.map(item => item.feature),
            currentById
          ),
        features: mergedBucketFeatures(bucket),
      }))
      .sort(bySort)
    const laterBuckets = [...laterBucketsByKey.values()]
      .map(bucket => ({
        ...bucket,
        deliverySprint:
          bucket.deliverySprint ??
          maxGroupCompletionEndSprint(
            bucket.features.map(item => item.feature),
            currentById
          ),
        features: mergedBucketFeatures(bucket),
      }))
      .sort(bySort)

    const placement = placementRows.filter(row => !bucketedPlacementFeatureIds.has(row.feature.id))

    return {
      approveEarlierBuckets: earlierBuckets,
      approveLaterBuckets: laterBuckets,
      approvePlacement: placement,
    }
  }, [
    approveChanges,
    approveCandidatePlacements,
    approveBaselinePlacements,
    approveCandidateFeatureMilestoneOverrides,
    approveBaselineFeatureMilestoneOverrides,
    approveCandidateFeatureStabilizationOverrides,
    approveBaselineFeatureStabilizationOverrides,
    approveFeaturesForDiff,
    approveProjects,
    approveMilestones,
    approveScenarioReleases,
    approveBaselineScenarioReleases,
  ])

  const hasAnyApproveChanges =
    approveEarlierBuckets.length > 0 ||
    approveLaterBuckets.length > 0 ||
    approvePlacement.length > 0

  const promoteMutation = useMutation({
    mutationFn: ({ id, comments }: { id: string; comments: string }) =>
      scenariosApi.promoteToDefault(id, { comments }),
    onSuccess: (scenario) => {
      if (scenario?.id) {
        queryClient.setQueryData(['scenario', scenario.id], scenario)
        queryClient.setQueryData<Scenario[]>(['scenarios'], (old) => {
          if (!old?.length) return old
          return old.map(s => ({
            ...s,
            isDefault: s.id === scenario.id,
          }))
        })
        queryClient.getQueriesData<Scenario>({ queryKey: ['scenario'] }).forEach(([queryKey, data]) => {
          if (!data) return
          const id = queryKey[1]
          if (typeof id !== 'string') return
          queryClient.setQueryData(queryKey, {
            ...data,
            isDefault: id === scenario.id,
          })
        })
      }
      queryClient.invalidateQueries({ queryKey: ['scenarios'] })
      queryClient.invalidateQueries({ queryKey: ['scenario'] })
      queryClient.invalidateQueries({ queryKey: ['placements'] })
      setPromoteError(null)
      if (scenario?.id) {
        setCurrentScenarioId(scenario.id)
      }
      setIsApproveModalOpen(false)
      setApproveComments('')
    },
    onError: (error: unknown) => {
      console.error('Failed to promote scenario:', error)
      const message =
        error instanceof Error ? error.message : 'Failed to promote scenario'
      setPromoteError(message)
    },
  })

  const duplicateMutation = useMutation({
    mutationFn: async (source: Scenario) => {
      const newName = `${source.name} Copy`
      const created = await scenariosApi.create({
        name: newName,
        parentScenarioId: source.id,
      })
      let priorities: string[] = []
      try {
        const parsed = JSON.parse(source.projectPriorities || '[]')
        priorities = Array.isArray(parsed) ? parsed : []
      } catch {
        priorities = []
      }
      await scenariosApi.update(created.id, {
        maintenanceSprintsPerQuarter: source.maintenanceSprintsPerQuarter,
        projectPriorities: priorities,
      })
      return created
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['scenarios'] })
      queryClient.invalidateQueries({ queryKey: ['placements'] })
      queryClient.invalidateQueries({ queryKey: ['scenario', created.id] })
      setCurrentScenarioId(created.id)
    },
    onError: (error) => {
      console.error('Failed to duplicate scenario:', error)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => scenariosApi.delete(id),
    onSuccess: (_, deletedId) => {
      queryClient.invalidateQueries({ queryKey: ['scenarios'] })
      // If we deleted the current scenario, switch to default or first available
      if (deletedId === currentScenarioId) {
        const remaining = scenarios.filter(s => s.id !== deletedId)
        const defaultScenario = remaining.find(s => s.isDefault) || remaining[0]
        if (defaultScenario) {
          setCurrentScenarioId(defaultScenario.id)
        }
      }
      setDeleteConfirmScenario(null)
    },
    onError: (error) => {
      console.error('Failed to delete scenario:', error)
      // Still close the dialog on error
      setDeleteConfirmScenario(null)
    },
  })

  const selectedScenario = scenarios.find(s => s.id === currentScenarioId)

  const handleDeleteClick = (e: React.MouseEvent, scenario: Scenario) => {
    e.preventDefault()
    e.stopPropagation()
    // Use setTimeout to allow the event to fully complete before opening the dialog
    setTimeout(() => {
      setDeleteConfirmScenario(scenario)
    }, 0)
  }

  return (
    <>
      <div className="flex items-center gap-2" data-testid="scenario-selector">
        <span className="text-sm text-gray-500">Scenario:</span>
        <Listbox value={currentScenarioId} onChange={setCurrentScenarioId}>
          <div className="relative">
            <Listbox.Button className="relative w-max max-w-[min(28rem,calc(100vw-8rem))] cursor-pointer rounded-lg bg-white py-2 pl-3 pr-10 text-left border border-gray-300 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 sm:text-sm">
              <span className="block truncate whitespace-nowrap">
                {selectedScenario?.name || 'Select scenario'}
              </span>
              <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-2">
                <ChevronUpDownIcon className="h-5 w-5 text-gray-400" />
              </span>
            </Listbox.Button>
            <Transition
              as={Fragment}
              leave="transition ease-in duration-100"
              leaveFrom="opacity-100"
              leaveTo="opacity-0"
            >
              <Listbox.Options className="absolute left-0 z-50 mt-1 max-h-60 min-w-full w-max overflow-auto rounded-md bg-white py-1 text-base shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none sm:text-sm">
                {scenarios.map((scenario) => (
                  <Listbox.Option
                    key={scenario.id}
                    value={scenario.id}
                    className={({ active }) =>
                      clsx(
                        'relative cursor-pointer select-none py-2 pl-10 pr-10',
                        active ? 'bg-primary-100 text-primary-900' : 'text-gray-900'
                      )
                    }
                  >
                    {({ selected, active }) => (
                      <>
                        <span className={clsx('block truncate', selected && 'font-medium')}>
                          {scenario.name}
                          {scenario.isDefault && (
                            <span className="ml-2 text-xs text-gray-500">(default)</span>
                          )}
                        </span>
                        {selected && (
                          <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-primary-600">
                            <CheckIcon className="h-5 w-5" />
                          </span>
                        )}
                        {!scenario.isDefault && (
                          <button
                            type="button"
                            onClick={(e) => handleDeleteClick(e, scenario)}
                            onMouseDown={(e) => e.stopPropagation()}
                            onPointerDown={(e) => e.stopPropagation()}
                            className={clsx(
                              'absolute inset-y-0 right-0 flex items-center pr-3',
                              active ? 'text-red-600' : 'text-gray-400 hover:text-red-500'
                            )}
                            title="Delete scenario"
                          >
                            <TrashIcon className="h-4 w-4" />
                          </button>
                        )}
                      </>
                    )}
                  </Listbox.Option>
                ))}
              </Listbox.Options>
            </Transition>
          </div>
        </Listbox>
        {pathname !== '/overview' && (
          <button
            onClick={() => setIsSettingsModalOpen(true)}
            className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg disabled:opacity-40"
            title="Scenario settings"
            disabled={!currentScenarioId || selectedScenario?.isDefault}
          >
            <Cog6ToothIcon className="w-5 h-5" />
          </button>
        )}
        {pathname === '/calendar' && (
          <button
            type="button"
            onClick={() => selectedScenario && duplicateMutation.mutate(selectedScenario)}
            className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg disabled:opacity-40"
            title="Duplicate scenario"
            disabled={!selectedScenario || duplicateMutation.isPending}
            data-testid="duplicate-scenario-btn"
          >
            <DocumentDuplicateIcon className="w-5 h-5" />
          </button>
        )}
        {pathname === '/overview' && (
          <button
            type="button"
            onClick={() => setIsApproveModalOpen(true)}
            className="px-3 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg disabled:opacity-40"
            title="Approve current scenario as the new default baseline"
            disabled={
              !currentScenarioId ||
              !selectedScenario ||
              selectedScenario.isDefault ||
              promoteMutation.isPending
            }
            data-testid="approve-scenario-btn"
          >
            Approve Scenario
          </button>
        )}
        {pathname !== '/overview' && (
          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
            title="Create new scenario"
          >
            <PlusIcon className="w-5 h-5" />
          </button>
        )}
      </div>

      <CreateScenarioModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        currentScenarioId={currentScenarioId}
        onCreated={(id) => setCurrentScenarioId(id)}
      />

      {selectedScenario && (
        <ScenarioSettingsModal
          isOpen={isSettingsModalOpen}
          onClose={() => setIsSettingsModalOpen(false)}
          scenario={selectedScenario}
        />
      )}

      {/* Approve scenario (promote to default) */}
      <Dialog
        open={isApproveModalOpen}
        onClose={() => {
          if (!promoteMutation.isPending) {
            setIsApproveModalOpen(false)
            setApproveComments('')
            setPromoteError(null)
          }
        }}
        className="relative z-50"
      >
        <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <Dialog.Panel className="mx-auto max-w-4xl w-full rounded-xl bg-white p-6 shadow-xl max-h-[min(97vh,64rem)] flex flex-col">
            <Dialog.Title className="text-lg font-medium text-gray-900 mb-2">
              Approve scenario
            </Dialog.Title>
            <p className="text-sm text-gray-600 mb-4">
              This will mark <span className="font-medium">{selectedScenario?.name}</span> as the
              default baseline and make it read-only. The previous default (
              <span className="font-medium">{defaultScenario?.name ?? '—'}</span>) will no longer be
              the baseline but can still be edited or deleted.
            </p>
            <div className="mb-4 flex-1 min-h-0 flex flex-col">
              <h3 className="text-sm font-semibold text-gray-800 mb-2">Changes vs previous default</h3>
              {!hasAnyApproveChanges ? (
                <div className="border border-gray-200 rounded-lg p-3 text-gray-500 italic text-sm">
                  No timing, milestone, or placement changes detected.
                </div>
              ) : (
                <div className="space-y-3 min-h-0 flex flex-col">
                  {(approveEarlierBuckets.length > 0 || approveLaterBuckets.length > 0) && (
                    <div className="grid grid-cols-2 gap-2 min-h-0 text-[10px] text-gray-600 flex-1">
                      <div className="flex flex-col min-h-0 min-w-0 border border-gray-200 rounded-lg bg-white">
                        <h4 className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wide px-2 pt-2 pb-1 border-b border-gray-100 shrink-0">
                          Earlier
                        </h4>
                        <div className="overflow-y-auto flex-1 min-h-0 px-2 py-1">
                          {approveEarlierBuckets.length === 0 ? (
                            <p className="text-gray-400 italic py-0.5">None</p>
                          ) : (
                            <ul className="space-y-0">
                              {approveEarlierBuckets.map(bucket => (
                                <ApproveMilestoneBucketCard
                                  key={`earlier-${bucket.project?.id || 'null'}-${bucket.milestone?.id || 'none'}`}
                                  project={bucket.project}
                                  milestone={bucket.milestone}
                                  quarterDiff={bucket.quarterDiff}
                                  removed={bucket.removed}
                                  features={bucket.features}
                                />
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-col min-h-0 min-w-0 border border-gray-200 rounded-lg bg-white">
                        <h4 className="text-[11px] font-semibold text-red-800 uppercase tracking-wide px-2 pt-2 pb-1 border-b border-gray-100 shrink-0">
                          Later
                        </h4>
                        <div className="overflow-y-auto flex-1 min-h-0 px-2 py-1">
                          {approveLaterBuckets.length === 0 ? (
                            <p className="text-gray-400 italic py-0.5">None</p>
                          ) : (
                            <ul className="space-y-0">
                              {approveLaterBuckets.map(bucket => (
                                <ApproveMilestoneBucketCard
                                  key={`later-${bucket.project?.id || 'null'}-${bucket.milestone?.id || 'none'}`}
                                  project={bucket.project}
                                  milestone={bucket.milestone}
                                  quarterDiff={bucket.quarterDiff}
                                  removed={bucket.removed}
                                  features={bucket.features}
                                />
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                  {approvePlacement.length > 0 && (
                    <div className="border border-gray-200 rounded-lg text-[10px] text-gray-600">
                      <h4 className="text-[11px] font-semibold text-gray-700 uppercase tracking-wide px-2 pt-2 pb-1 border-b border-gray-100">
                        Placement changes
                      </h4>
                      <div className="overflow-y-auto max-h-40 px-2 py-1.5">
                        <ul className="space-y-0.5">
                          {approvePlacement.map((row) => (
                            <li key={`${row.kind}-${row.feature.id}`} className="min-w-0">
                              <span className="font-medium text-gray-800">• {row.feature.title}</span>
                              {row.kind === 'added' && (
                                <span className="text-gray-500"> — newly placed vs previous default</span>
                              )}
                              {row.kind === 'removed' && (
                                <span className="text-gray-500"> — no longer placed vs previous default</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            <label className="block mb-4">
              <span className="text-sm font-medium text-gray-700">Comments (optional)</span>
              <textarea
                value={approveComments}
                onChange={(e) => setApproveComments(e.target.value)}
                rows={3}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                placeholder="Notes for this approval…"
              />
            </label>
            {promoteError && (
              <p className="mb-3 text-sm text-red-600" role="alert">
                {promoteError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsApproveModalOpen(false)
                  setApproveComments('')
                  setPromoteError(null)
                }}
                disabled={promoteMutation.isPending}
                className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setPromoteError(null)
                  if (currentScenarioId) {
                    promoteMutation.mutate({
                      id: currentScenarioId,
                      comments: approveComments.trim(),
                    })
                  }
                }}
                disabled={
                  promoteMutation.isPending ||
                  !currentScenarioId ||
                  !selectedScenario ||
                  selectedScenario.isDefault
                }
                className="px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg disabled:opacity-50"
              >
                {promoteMutation.isPending ? 'Approving…' : 'Approve'}
              </button>
            </div>
          </Dialog.Panel>
        </div>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={!!deleteConfirmScenario}
        onClose={() => setDeleteConfirmScenario(null)}
        className="relative z-50"
      >
        <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
        <div className="fixed inset-0 flex items-center justify-center p-4">
          <Dialog.Panel className="mx-auto max-w-sm w-full rounded-xl bg-white p-6 shadow-xl">
            <Dialog.Title className="text-lg font-medium text-gray-900 mb-2">
              Delete Scenario
            </Dialog.Title>
            <p className="text-sm text-gray-600 mb-6">
              Are you sure you want to delete "<span className="font-medium">{deleteConfirmScenario?.name}</span>"? 
              This will also delete all placements for this scenario. This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmScenario(null)}
                className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (deleteConfirmScenario) {
                    deleteMutation.mutate(deleteConfirmScenario.id)
                  }
                }}
                disabled={deleteMutation.isPending}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-50"
              >
                {deleteMutation.isPending ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </Dialog.Panel>
        </div>
      </Dialog>
    </>
  )
}

interface CreateScenarioModalProps {
  isOpen: boolean
  onClose: () => void
  currentScenarioId: string | null
  onCreated: (id: string) => void
}

function CreateScenarioModal({ isOpen, onClose, currentScenarioId, onCreated }: CreateScenarioModalProps) {
  const queryClient = useQueryClient()
  const [newScenarioName, setNewScenarioName] = useState('')
  const [autoSchedule, setAutoSchedule] = useState(false)
  const [projectPriorities, setProjectPriorities] = useState<string[]>([])
  const [maintenanceSprintsPerQuarter, setMaintenanceSprintsPerQuarter] = useState(0)
  const [maintenanceInput, setMaintenanceInput] = useState('0')
  const [maintenanceError, setMaintenanceError] = useState<string | null>(null)

  const { data: scenarios = [] } = useQuery({
    queryKey: ['scenarios'],
    queryFn: scenariosApi.list,
  })

  const { data: projects = [], isLoading: projectsLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: projectsApi.list,
  })

  const selectedScenario = scenarios.find(s => s.id === currentScenarioId)

  // Reset state when modal opens or projects load
  useEffect(() => {
    if (isOpen && projects.length > 0) {
      setProjectPriorities(projects.map(p => p.id))
    }
    if (!isOpen) {
      setNewScenarioName('')
      setAutoSchedule(false)
      setProjectPriorities([])
      setMaintenanceSprintsPerQuarter(0)
      setMaintenanceInput('0')
      setMaintenanceError(null)
    }
  }, [isOpen, projects])

  const createMutation = useMutation({
    mutationFn: async (maintenanceOverride?: number) => {
      // Only clone from a parent that exists in the currently loaded scenario list.
      // This avoids FK failures when a stale scenario id remains selected in client state.
      const validParentScenarioId =
        !autoSchedule && selectedScenario ? selectedScenario.id : undefined
      const response = await scenariosApi.create({
        name: newScenarioName.trim(),
        parentScenarioId: validParentScenarioId,
      })
      
      // If auto-schedule is enabled, call the auto-schedule endpoint
      if (autoSchedule && response.id) {
        console.log('Calling auto-schedule for scenario:', response.id)
        console.log('With project priorities:', projectPriorities)
        
        const autoScheduleResponse = await fetch('/api/scenarios/' + response.id + '/auto-schedule', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectPriorities,
            maintenanceSprintsPerQuarter: maintenanceOverride ?? maintenanceSprintsPerQuarter,
          }),
        })
        
        if (!autoScheduleResponse.ok) {
          const errorData = await autoScheduleResponse.json()
          console.error('Auto-schedule failed:', errorData)
          throw new Error(errorData.message || 'Auto-schedule failed')
        }
        
        const result = await autoScheduleResponse.json()
        console.log('Auto-schedule result:', result)
      }
      
      return response
    },
    onSuccess: (newScenario) => {
      if (!newScenario?.id) {
        console.error('Create scenario response missing id', newScenario)
        return
      }
      queryClient.setQueryData<Scenario[]>(['scenarios'], (old = []) =>
        old.some((s) => s.id === newScenario.id) ? old : [...old, newScenario],
      )
      // Defer selecting the new scenario until after React Query subscribers see the updated list.
      // Otherwise Headless UI Listbox can treat the new id as invalid (not in options yet) and snap back to another scenario.
      queueMicrotask(() => {
        onCreated(newScenario.id)
        queryClient.invalidateQueries({ queryKey: ['scenarios'] })
        queryClient.invalidateQueries({ queryKey: ['placements'] })
        queryClient.invalidateQueries({ queryKey: ['features'] })
        onClose()
        setNewScenarioName('')
        setAutoSchedule(false)
        setProjectPriorities([])
      })
    },
  })

  const handleCreate = () => {
    if (!newScenarioName.trim()) return
    let parsedMaintenanceOverride: number | undefined
    if (autoSchedule) {
      const trimmed = maintenanceInput.trim()
      const parsed = Number.parseInt(trimmed, 10)
      const isIntegerString = /^\d+$/.test(trimmed)
      const isValid = isIntegerString && parsed >= 0 && parsed <= 30
      if (!isValid) {
        setMaintenanceError('Maintenance must be an integer between 0 and 30.')
        return
      }
      setMaintenanceError(null)
      parsedMaintenanceOverride = parsed
    }
    createMutation.mutate(parsedMaintenanceOverride)
  }

  // DnD sensors
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (over && active.id !== over.id) {
      setProjectPriorities((items) => {
        const oldIndex = items.indexOf(active.id as string)
        const newIndex = items.indexOf(over.id as string)
        return arrayMove(items, oldIndex, newIndex)
      })
    }
  }

  // Use projectPriorities if set, otherwise fall back to projects order
  const orderedProjects = projectPriorities.length > 0
    ? projectPriorities
        .map(id => projects.find(p => p.id === id))
        .filter((p): p is Project => p !== undefined)
    : projects

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      className="relative z-50"
    >
      <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <Dialog.Panel className="mx-auto max-w-md w-full rounded-xl bg-white p-6 shadow-xl">
          <Dialog.Title className="text-lg font-medium text-gray-900 mb-4">
            Create New Scenario
          </Dialog.Title>
          
          {!autoSchedule && (
            <p className="text-sm text-gray-500 mb-4">
              This will create a new scenario based on "{selectedScenario?.name || 'current'}".
            </p>
          )}

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Scenario Name
              </label>
              <input
                type="text"
                value={newScenarioName}
                onChange={(e) => setNewScenarioName(e.target.value)}
                placeholder="e.g., Q3 Alternative"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                onKeyDown={(e) => e.key === 'Enter' && !autoSchedule && handleCreate()}
              />
            </div>

            <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
              <input
                type="checkbox"
                id="auto-schedule"
                checked={autoSchedule}
                onChange={(e) => setAutoSchedule(e.target.checked)}
                className="w-4 h-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
              />
              <label htmlFor="auto-schedule" className="flex-1">
                <div className="flex items-center gap-2">
                  <SparklesIcon className="w-4 h-4 text-primary-600" />
                  <span className="text-sm font-medium text-gray-900">Auto-schedule features</span>
                </div>
                <p className="text-xs text-gray-500 mt-0.5">
                  Automatically place all features using project priorities
                </p>
              </label>
            </div>

            {autoSchedule && (
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Team Maintenance Capacity per Quarter
                  </label>
                  <p className="text-xs text-gray-500 mb-2">
                    Total squad-sprints to reserve for maintenance (distributed across squads)
                  </p>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={maintenanceInput}
                    onChange={(e) => {
                      setMaintenanceError(null)
                      setMaintenanceInput(e.target.value)
                    }}
                    className="w-24 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 text-sm"
                  />
                  <span className="ml-2 text-sm text-gray-500">
                    squad-sprints
                  </span>
                  {maintenanceError && (
                    <p className="mt-1 text-xs text-red-600">{maintenanceError}</p>
                  )}
                </div>

                <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Project Priority
                </label>
                <p className="text-xs text-gray-500 mb-2">
                  Drag to reorder. Higher priority projects are scheduled first.
                </p>
                {projectsLoading ? (
                  <div className="flex items-center justify-center py-4 text-gray-500 text-sm">
                    Loading projects...
                  </div>
                ) : orderedProjects.length === 0 ? (
                  <div className="flex items-center justify-center py-4 text-gray-500 text-sm">
                    No projects found. Create projects in Settings first.
                  </div>
                ) : (
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleDragEnd}
                  >
                    <SortableContext
                      items={projectPriorities}
                      strategy={verticalListSortingStrategy}
                    >
                      <div className="border border-gray-200 rounded-lg max-h-48 overflow-y-auto">
                        {orderedProjects.map((project, index) => (
                          <SortableProjectItem
                            key={project.id}
                            project={project}
                            index={index}
                          />
                        ))}
                      </div>
                    </SortableContext>
                  </DndContext>
                )}
                </div>
              </div>
            )}
          </div>

          <div className="mt-6 flex justify-end gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              onClick={handleCreate}
              disabled={!newScenarioName.trim() || createMutation.isPending}
              className="px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg disabled:opacity-50 flex items-center gap-2"
            >
              {createMutation.isPending ? (
                'Creating...'
              ) : autoSchedule ? (
                <>
                  <SparklesIcon className="w-4 h-4" />
                  Create & Schedule
                </>
              ) : (
                'Create'
              )}
            </button>
          </div>
        </Dialog.Panel>
      </div>
    </Dialog>
  )
}

interface SortableProjectItemProps {
  project: Project
  index: number
}

function SortableProjectItem({ project, index }: SortableProjectItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: project.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={clsx(
        'flex items-center gap-3 p-2 bg-white border-b border-gray-100 last:border-b-0',
        isDragging && 'shadow-lg z-10 bg-primary-50'
      )}
    >
      <button
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing p-1 text-gray-400 hover:text-gray-600"
      >
        <Bars3Icon className="w-4 h-4" />
      </button>
      <span className="text-sm text-gray-500 w-6">{index + 1}.</span>
      <div
        className="w-3 h-3 rounded-full flex-shrink-0"
        style={{ backgroundColor: project.color }}
      />
      <span className="flex-1 text-sm text-gray-900 truncate">{project.name}</span>
    </div>
  )
}

interface ScenarioSettingsModalProps {
  isOpen: boolean
  onClose: () => void
  scenario: Scenario
}

function ScenarioSettingsModal({ isOpen, onClose, scenario }: ScenarioSettingsModalProps) {
  const queryClient = useQueryClient()
  const [scenarioName, setScenarioName] = useState(scenario.name)
  const [maintenanceInput, setMaintenanceInput] = useState(String(scenario.maintenanceSprintsPerQuarter))
  const [maintenanceError, setMaintenanceError] = useState<string | null>(null)
  const [projectPriorities, setProjectPriorities] = useState<string[]>([])

  const { data: projects = [], isLoading: projectsLoading } = useQuery({
    queryKey: ['projects'],
    queryFn: projectsApi.list,
  })

  // Reset state when modal opens - load saved priorities or default to all projects
  useEffect(() => {
    if (isOpen) {
      setScenarioName(scenario.name)
      setMaintenanceInput(String(scenario.maintenanceSprintsPerQuarter))
      setMaintenanceError(null)
      if (projects.length > 0) {
        // Try to load saved priorities
        let savedPriorities: string[] = []
        try {
          savedPriorities = JSON.parse(scenario.projectPriorities || '[]')
        } catch {
          savedPriorities = []
        }
        
        // Use saved priorities if they exist and are valid, otherwise default to all projects
        if (savedPriorities.length > 0) {
          // Filter to only include projects that still exist, and add any new projects at the end
          const existingProjectIds = new Set(projects.map(p => p.id))
          const validSavedPriorities = savedPriorities.filter(id => existingProjectIds.has(id))
          const newProjects = projects.filter(p => !savedPriorities.includes(p.id)).map(p => p.id)
          setProjectPriorities([...validSavedPriorities, ...newProjects])
        } else {
          setProjectPriorities(projects.map(p => p.id))
        }
      }
    }
  }, [isOpen, scenario, projects])

  const trimmedName = scenarioName.trim()
  const canSave = trimmedName.length > 0
  const parseMaintenanceFromInput = () => {
    const trimmed = maintenanceInput.trim()
    const parsed = Number.parseInt(trimmed, 10)
    const isIntegerString = /^\d+$/.test(trimmed)
    const isValid = isIntegerString && parsed >= 0 && parsed <= 30
    if (!isValid) {
      setMaintenanceError('Maintenance must be an integer between 0 and 30.')
      return null
    }
    setMaintenanceError(null)
    return parsed
  }

  // Save settings without re-scheduling
  const saveSettingsMutation = useMutation({
    mutationFn: async (maintenanceValue: number) => {
      return scenariosApi.update(scenario.id, {
        name: trimmedName,
        maintenanceSprintsPerQuarter: maintenanceValue,
        projectPriorities,
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['scenarios'] })
      queryClient.invalidateQueries({ queryKey: ['scenario', scenario.id] })
      onClose()
    },
  })

  // Re-run auto-schedule: persist form (name, priorities, maintenance) then reschedule
  const autoScheduleMutation = useMutation({
    mutationFn: async (maintenanceValue: number) => {
      await scenariosApi.update(scenario.id, {
        name: trimmedName,
        maintenanceSprintsPerQuarter: maintenanceValue,
        projectPriorities,
      })
      return scenariosApi.autoSchedule(scenario.id, {
        projectPriorities,
        maintenanceSprintsPerQuarter: maintenanceValue,
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['scenarios'] })
      queryClient.invalidateQueries({ queryKey: ['scenario', scenario.id] })
      queryClient.invalidateQueries({ queryKey: ['placements'] })
      onClose()
    },
  })

  // DnD sensors
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (over && active.id !== over.id) {
      setProjectPriorities((items) => {
        const oldIndex = items.indexOf(active.id as string)
        const newIndex = items.indexOf(over.id as string)
        return arrayMove(items, oldIndex, newIndex)
      })
    }
  }

  const orderedProjects = projectPriorities.length > 0
    ? projectPriorities
        .map(id => projects.find(p => p.id === id))
        .filter((p): p is Project => p !== undefined)
    : projects

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      className="relative z-50"
    >
      <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <Dialog.Panel className="mx-auto max-w-md w-full rounded-xl bg-white p-6 shadow-xl">
          <Dialog.Title className="text-lg font-medium text-gray-900 mb-4">
            Scenario Settings
          </Dialog.Title>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Scenario name
              </label>
              <input
                type="text"
                value={scenarioName}
                onChange={(e) => setScenarioName(e.target.value)}
                placeholder="Scenario name"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Team Maintenance Capacity per Quarter
              </label>
              <p className="text-xs text-gray-500 mb-2">
                Total squad-sprints to reserve for maintenance (distributed across squads)
              </p>
              <input
                type="text"
                inputMode="numeric"
                value={maintenanceInput}
                onChange={(e) => {
                  setMaintenanceError(null)
                  setMaintenanceInput(e.target.value)
                }}
                className="w-24 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 text-sm"
              />
              <span className="ml-2 text-sm text-gray-500">
                squad-sprints
              </span>
              {maintenanceError && (
                <p className="mt-1 text-xs text-red-600">{maintenanceError}</p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Project Priority
              </label>
              <p className="text-xs text-gray-500 mb-2">
                Drag to reorder. Higher priority projects are scheduled first.
              </p>
              {projectsLoading ? (
                <div className="flex items-center justify-center py-4 text-gray-500 text-sm">
                  Loading projects...
                </div>
              ) : orderedProjects.length === 0 ? (
                <div className="flex items-center justify-center py-4 text-gray-500 text-sm">
                  No projects found.
                </div>
              ) : (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext
                    items={projectPriorities}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="border border-gray-200 rounded-lg max-h-48 overflow-y-auto">
                      {orderedProjects.map((project, index) => (
                        <SortableProjectItem
                          key={project.id}
                          project={project}
                          index={index}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              )}
            </div>
          </div>

          <div className="mt-6 flex justify-end gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                const parsed = parseMaintenanceFromInput()
                if (parsed == null) return
                saveSettingsMutation.mutate(parsed)
              }}
              disabled={!canSave || saveSettingsMutation.isPending || autoScheduleMutation.isPending}
              className="px-4 py-2 text-sm font-medium text-white bg-gray-600 hover:bg-gray-700 rounded-lg disabled:opacity-50"
            >
              {saveSettingsMutation.isPending ? 'Saving...' : 'Save Settings'}
            </button>
            <button
              onClick={() => {
                const parsed = parseMaintenanceFromInput()
                if (parsed == null) return
                autoScheduleMutation.mutate(parsed)
              }}
              disabled={!canSave || autoScheduleMutation.isPending || saveSettingsMutation.isPending}
              className="px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg disabled:opacity-50 flex items-center gap-2"
            >
              {autoScheduleMutation.isPending ? (
                'Scheduling...'
              ) : (
                <>
                  <SparklesIcon className="w-4 h-4" />
                  Re-run Auto-Schedule
                </>
              )}
            </button>
          </div>
        </Dialog.Panel>
      </div>
    </Dialog>
  )
}
