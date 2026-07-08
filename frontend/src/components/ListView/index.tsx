import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { PlusIcon, PencilIcon, TrashIcon } from '@heroicons/react/24/outline'
import { featuresApi, projectsApi, milestonesApi, scenariosApi } from '../../api'
import { useAppStore } from '../../store'
import type { Feature, FeaturePlacement, Milestone } from '../../types'
import { effectiveFeatureCostSprints, effectiveFeatureMilestoneId } from '../../utils/placementCost'
import FeatureModal from './FeatureModal'
import { MilestoneChip, ProjectChip } from '../common/ProjectMilestoneChips'
import clsx from 'clsx'

type SortColumn = 'title' | 'project' | 'milestone' | 'costSprints' | 'dateAdded'
type SortDirection = 'asc' | 'desc'
const MIN_COLUMN_WIDTH = 120

function AdaptiveListProjectChip({ name, color }: { name: string; color: string }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [abbreviate, setAbbreviate] = useState(false)

  useLayoutEffect(() => {
    const container = containerRef.current
    if (!container) return

    const update = () => {
      const label = container.querySelector<HTMLElement>('[data-chip-label-text]')
      if (!label) return
      setAbbreviate(label.scrollWidth > label.clientWidth + 1)
    }

    const ro = new ResizeObserver(update)
    ro.observe(container)
    update()
    return () => ro.disconnect()
  }, [name])

  return (
    <div ref={containerRef} className="max-w-full">
      <ProjectChip
        name={name}
        color={color}
        adaptiveCompact
        abbreviate={abbreviate}
        className="max-w-full align-middle"
      />
    </div>
  )
}

export default function ListView() {
  const queryClient = useQueryClient()
  const { currentScenarioId } = useAppStore()
  const [selectedFeature, setSelectedFeature] = useState<Feature | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [filterProjectId, setFilterProjectId] = useState<string>('')
  const [filterMilestoneId, setFilterMilestoneId] = useState<string>('')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [isDeleting, setIsDeleting] = useState(false)
  const [columnWidths, setColumnWidths] = useState<Record<SortColumn, number>>({
    title: 320,
    project: 180,
    milestone: 180,
    costSprints: 140,
    dateAdded: 160,
  })
  const [sortConfig, setSortConfig] = useState<{ column: SortColumn; direction: SortDirection }>({
    column: 'title',
    direction: 'asc',
  })
  const resizeStateRef = useRef<{ column: SortColumn; startX: number; startWidth: number } | null>(null)

  const { data: rawFeatures = [], isLoading } = useQuery({
    queryKey: ['features', filterProjectId, filterMilestoneId, currentScenarioId ?? ''],
    queryFn: () =>
      featuresApi.list({
        projectId: filterProjectId || undefined,
        milestoneId: filterMilestoneId && !currentScenarioId ? filterMilestoneId : undefined,
      }),
  })

  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: projectsApi.list,
  })

  const { data: milestones = [] } = useQuery({
    queryKey: ['milestones'],
    queryFn: milestonesApi.list,
  })

  const { data: scenarioPlacements = [] } = useQuery({
    queryKey: ['placements', currentScenarioId],
    queryFn: () =>
      currentScenarioId ? scenariosApi.getPlacements(currentScenarioId) : Promise.resolve([]),
    enabled: !!currentScenarioId,
  })

  const { data: scenarioFeatureMilestoneOverrides = [] } = useQuery({
    queryKey: ['featureMilestoneOverrides', currentScenarioId],
    queryFn: () =>
      currentScenarioId ? scenariosApi.getFeatureMilestoneOverrides(currentScenarioId) : Promise.resolve([]),
    enabled: !!currentScenarioId,
  })

  const placementByFeatureId = useMemo(() => {
    const m = new Map<string, FeaturePlacement>()
    for (const p of scenarioPlacements) {
      m.set(p.featureId, p)
    }
    return m
  }, [scenarioPlacements])

  const milestoneById = useMemo(() => {
    const m = new Map<string, Milestone>()
    for (const ms of milestones) {
      m.set(ms.id, ms)
    }
    return m
  }, [milestones])

  const scenarioFeatureMilestoneOverrideByFeatureId = useMemo(() => {
    const m = new Map<string, { milestoneIdOverride: string }>()
    for (const override of scenarioFeatureMilestoneOverrides) {
      m.set(override.featureId, { milestoneIdOverride: override.milestoneIdOverride })
    }
    return m
  }, [scenarioFeatureMilestoneOverrides])

  const features = useMemo(() => {
    if (!filterMilestoneId || !currentScenarioId) return rawFeatures
    return rawFeatures.filter(f => {
      const pl = placementByFeatureId.get(f.id)
      const scenarioOverride = scenarioFeatureMilestoneOverrideByFeatureId.get(f.id)
      const eff = effectiveFeatureMilestoneId(f, pl, scenarioOverride)
      return eff === filterMilestoneId
    })
  }, [rawFeatures, filterMilestoneId, currentScenarioId, placementByFeatureId, scenarioFeatureMilestoneOverrideByFeatureId])

  /** Cost shown in list: scenario roadmap width when placed, else global feature default. */
  const listCostSprints = useCallback(
    (feature: Feature) => {
      const pl = placementByFeatureId.get(feature.id)
      return pl ? effectiveFeatureCostSprints(feature, pl) : feature.costSprints
    },
    [placementByFeatureId],
  )

  const selectedFeatureForModal = useMemo(() => {
    if (!selectedFeature) return null
    const pl = placementByFeatureId.get(selectedFeature.id)
    const scenarioOverride = scenarioFeatureMilestoneOverrideByFeatureId.get(selectedFeature.id)
    const effMid = effectiveFeatureMilestoneId(selectedFeature, pl, scenarioOverride)
    return {
      ...selectedFeature,
      costSprints: pl ? effectiveFeatureCostSprints(selectedFeature, pl) : selectedFeature.costSprints,
      milestoneId: effMid,
      milestone: effMid ? milestoneById.get(effMid) : null,
    }
  }, [selectedFeature, placementByFeatureId, scenarioFeatureMilestoneOverrideByFeatureId, milestoneById])

  const deleteMutation = useMutation({
    mutationFn: featuresApi.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['features'] })
    },
  })

  const handleCreate = () => {
    setSelectedFeature(null)
    setIsModalOpen(true)
  }

  const handleEdit = (feature: Feature) => {
    setSelectedFeature(feature)
    setIsModalOpen(true)
  }

  const handleDelete = (id: string) => {
    if (confirm('Are you sure you want to delete this feature?')) {
      deleteMutation.mutate(id)
    }
  }

  const handleSelectAll = () => {
    if (selectedIds.size === features.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(features.map(f => f.id)))
    }
  }

  const handleSelectOne = (id: string) => {
    const newSelected = new Set(selectedIds)
    if (newSelected.has(id)) {
      newSelected.delete(id)
    } else {
      newSelected.add(id)
    }
    setSelectedIds(newSelected)
  }

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return
    
    const count = selectedIds.size
    if (!confirm(`Are you sure you want to delete ${count} feature${count > 1 ? 's' : ''}?`)) {
      return
    }

    setIsDeleting(true)
    try {
      // Delete all selected features
      await Promise.all(
        Array.from(selectedIds).map(id => featuresApi.delete(id))
      )
      queryClient.invalidateQueries({ queryKey: ['features'] })
      setSelectedIds(new Set())
    } catch (error) {
      console.error('Error deleting features:', error)
      alert('Some features could not be deleted')
    } finally {
      setIsDeleting(false)
    }
  }

  const handleSort = (column: SortColumn) => {
    setSortConfig((prev) =>
      prev.column === column
        ? { column, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : { column, direction: 'asc' }
    )
  }

  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      const resizeState = resizeStateRef.current
      if (!resizeState) return

      const delta = event.clientX - resizeState.startX
      const nextWidth = Math.max(MIN_COLUMN_WIDTH, resizeState.startWidth + delta)

      setColumnWidths((prev) => ({
        ...prev,
        [resizeState.column]: nextWidth,
      }))
    }

    const handleMouseUp = () => {
      resizeStateRef.current = null
      document.body.style.userSelect = ''
      document.body.style.cursor = ''
    }

    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [])

  const startResize = (event: React.MouseEvent, column: SortColumn) => {
    event.preventDefault()
    event.stopPropagation()

    resizeStateRef.current = {
      column,
      startX: event.clientX,
      startWidth: columnWidths[column],
    }

    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'
  }

  const isAllSelected = features.length > 0 && selectedIds.size === features.length
  const isSomeSelected = selectedIds.size > 0 && selectedIds.size < features.length

  const effectiveMilestoneName = useCallback(
    (feature: Feature) => {
      const pl = placementByFeatureId.get(feature.id)
      const scenarioOverride = scenarioFeatureMilestoneOverrideByFeatureId.get(feature.id)
      const id = effectiveFeatureMilestoneId(feature, pl, scenarioOverride)
      if (!id) return ''
      return milestoneById.get(id)?.name ?? ''
    },
    [placementByFeatureId, milestoneById, scenarioFeatureMilestoneOverrideByFeatureId],
  )

  const sortedFeatures = useMemo(() => {
    const directionMultiplier = sortConfig.direction === 'asc' ? 1 : -1
    return [...features].sort((a, b) => {
      switch (sortConfig.column) {
        case 'title':
          return a.title.localeCompare(b.title) * directionMultiplier
        case 'project':
          return ((a.project?.name || '').localeCompare(b.project?.name || '')) * directionMultiplier
        case 'milestone':
          return (effectiveMilestoneName(a).localeCompare(effectiveMilestoneName(b))) * directionMultiplier
        case 'costSprints':
          return (listCostSprints(a) - listCostSprints(b)) * directionMultiplier
        case 'dateAdded':
          return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * directionMultiplier
        default:
          return 0
      }
    })
  }, [features, sortConfig, listCostSprints, effectiveMilestoneName])

  const formatDateAdded = (createdAt: string) => {
    const date = new Date(createdAt)
    if (Number.isNaN(date.getTime())) return '-'
    return date.toLocaleDateString()
  }

  return (
    <div className="h-full flex flex-col p-6">
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-semibold text-gray-900">Features</h2>
        <div className="flex items-center gap-3">
          {selectedIds.size > 0 && (
            <button
              onClick={handleBulkDelete}
              disabled={isDeleting}
              className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50"
            >
              <TrashIcon className="w-5 h-5" />
              {isDeleting ? 'Deleting...' : `Delete (${selectedIds.size})`}
            </button>
          )}
          <button
            onClick={handleCreate}
            data-testid="add-feature-btn"
            className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
          >
            <PlusIcon className="w-5 h-5" />
            Add Feature
          </button>
        </div>
      </div>

      <div className="flex gap-4 mb-4">
        <select
          value={filterProjectId}
          onChange={(e) => setFilterProjectId(e.target.value)}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <option value="">All Projects</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
        <select
          value={filterMilestoneId}
          onChange={(e) => setFilterMilestoneId(e.target.value)}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <option value="">All Milestones</option>
          {milestones.map((milestone) => (
            <option key={milestone.id} value={milestone.id}>
              {milestone.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
          </div>
        ) : features.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 text-gray-500">
            <p className="text-lg">No features yet</p>
            <p className="text-sm">Create your first feature to get started</p>
          </div>
        ) : (
          <table className="w-full table-fixed">
            <thead className="bg-gray-50 sticky top-0 z-10">
              <tr>
                <th className="px-4 py-3 text-left w-12">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = isSomeSelected
                    }}
                    onChange={handleSelectAll}
                    className="w-4 h-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                  />
                </th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600 relative" style={{ width: `${columnWidths.title}px`, minWidth: `${MIN_COLUMN_WIDTH}px` }}>
                  <button
                    type="button"
                    data-testid="sort-title-btn"
                    onClick={() => handleSort('title')}
                    className="flex items-center gap-1 w-full text-left py-1 -my-1 px-1 -mx-1 rounded hover:bg-gray-200 cursor-pointer pr-3"
                  >
                    <span>Title</span>
                    {sortConfig.column === 'title' && (
                      <span className="text-xs text-gray-400">
                        {sortConfig.direction === 'asc' ? '▲' : '▼'}
                      </span>
                    )}
                  </button>
                  <div
                    onMouseDown={(e) => startResize(e, 'title')}
                    className="absolute top-1/2 -translate-y-1/2 right-0 h-10 w-2 cursor-col-resize bg-gray-200 hover:bg-gray-300 rounded-r-lg rounded-l-lg"
                    aria-hidden="true"
                  />
                </th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600 relative" style={{ width: `${columnWidths.project}px`, minWidth: `${MIN_COLUMN_WIDTH}px` }}>
                  <button
                    type="button"
                    onClick={() => handleSort('project')}
                    className="flex items-center gap-1 w-full text-left py-1 -my-1 px-1 -mx-1 rounded hover:bg-gray-100 cursor-pointer pr-3"
                  >
                    <span>Project</span>
                    {sortConfig.column === 'project' && (
                      <span className="text-xs text-gray-400">
                        {sortConfig.direction === 'asc' ? '▲' : '▼'}
                      </span>
                    )}
                  </button>
                  <div
                    onMouseDown={(e) => startResize(e, 'project')}
                    className="absolute top-1/2 -translate-y-1/2 right-0 h-10 w-2 cursor-col-resize bg-gray-200 hover:bg-gray-300 rounded-r-lg rounded-l-lg"
                    aria-hidden="true"
                  />
                </th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600 relative" style={{ width: `${columnWidths.milestone}px`, minWidth: `${MIN_COLUMN_WIDTH}px` }}>
                  <button
                    type="button"
                    onClick={() => handleSort('milestone')}
                    className="flex items-center gap-1 w-full text-left py-1 -my-1 px-1 -mx-1 rounded hover:bg-gray-200 cursor-pointer pr-3"
                  >
                    <span>Milestone</span>
                    {sortConfig.column === 'milestone' && (
                      <span className="text-xs text-gray-400">
                        {sortConfig.direction === 'asc' ? '▲' : '▼'}
                      </span>
                    )}
                  </button>
                  <div
                    onMouseDown={(e) => startResize(e, 'milestone')}
                    className="absolute top-1/2 -translate-y-1/2 right-0 h-10 w-2 cursor-col-resize bg-gray-200 hover:bg-gray-300 rounded-r-lg rounded-l-lg"
                    aria-hidden="true"
                  />
                </th>
                <th
                  className="px-4 py-3 text-left text-sm font-medium text-gray-600 relative"
                  style={{ width: `${columnWidths.costSprints}px`, minWidth: `${MIN_COLUMN_WIDTH}px` }}
                  title="For the selected scenario: sprint count from the roadmap if the feature is placed (including per-scenario size override); otherwise the list default. Red = longer than the feature’s default cost; green = shorter; neutral = same as default."
                >
                  <button
                    type="button"
                    data-testid="sort-cost-btn"
                    onClick={() => handleSort('costSprints')}
                    className="flex items-center gap-1 w-full text-left py-1 -my-1 px-1 -mx-1 rounded hover:bg-gray-200 cursor-pointer pr-3"
                  >
                    <span>Cost (Sprints)</span>
                    {sortConfig.column === 'costSprints' && (
                      <span className="text-xs text-gray-400">
                        {sortConfig.direction === 'asc' ? '▲' : '▼'}
                      </span>
                    )}
                  </button>
                  <div
                    onMouseDown={(e) => startResize(e, 'costSprints')}
                    className="absolute top-1/2 -translate-y-1/2 right-0 h-10 w-2 cursor-col-resize bg-gray-200 hover:bg-gray-300 rounded-r-lg rounded-l-lg"
                    aria-hidden="true"
                  />
                </th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600 relative" style={{ width: `${columnWidths.dateAdded}px`, minWidth: `${MIN_COLUMN_WIDTH}px` }}>
                  <button
                    type="button"
                    data-testid="sort-date-added-btn"
                    onClick={() => handleSort('dateAdded')}
                    className="flex items-center gap-1 w-full text-left py-1 -my-1 px-1 -mx-1 rounded hover:bg-gray-200 cursor-pointer pr-3"
                  >
                    <span>Date Added</span>
                    {sortConfig.column === 'dateAdded' && (
                      <span className="text-xs text-gray-400">
                        {sortConfig.direction === 'asc' ? '▲' : '▼'}
                      </span>
                    )}
                  </button>
                  <div
                    onMouseDown={(e) => startResize(e, 'dateAdded')}
                    className="absolute top-1/2 -translate-y-1/2 right-0 h-10 w-2 cursor-col-resize bg-gray-200 hover:bg-gray-300 rounded-r-lg rounded-l-lg"
                    aria-hidden="true"
                  />
                </th>
                <th className="px-4 py-3 text-right text-sm font-medium text-gray-600">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {sortedFeatures.map((feature) => {
                const pl = placementByFeatureId.get(feature.id)
                const scenarioOverride = scenarioFeatureMilestoneOverrideByFeatureId.get(feature.id)
                const effMid = effectiveFeatureMilestoneId(feature, pl, scenarioOverride)
                const effMilestone = effMid ? milestoneById.get(effMid) : null
                const costShown = listCostSprints(feature)
                const costClass =
                  costShown > feature.costSprints
                    ? 'text-red-600 font-medium'
                    : costShown < feature.costSprints
                      ? 'text-green-600 font-medium'
                      : 'text-gray-600'
                return (
                <tr 
                  key={feature.id} 
                  className={clsx(
                    'hover:bg-gray-50',
                    selectedIds.has(feature.id) && 'bg-primary-50'
                  )}
                >
                  <td className="px-4 py-3" style={{ width: `${columnWidths.title}px`, minWidth: `${MIN_COLUMN_WIDTH}px` }}>
                    <input
                      type="checkbox"
                      checked={selectedIds.has(feature.id)}
                      onChange={() => handleSelectOne(feature.id)}
                      className="w-4 h-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={clsx(
                          'w-3 h-3 rounded-full',
                          feature.project?.color ? '' : 'bg-gray-300'
                        )}
                        style={feature.project?.color ? { backgroundColor: feature.project.color } : {}}
                      />
                      <div>
                        <div className="font-medium text-gray-900">{feature.title}</div>
                        {feature.description && (
                          <div className="text-sm text-gray-500 truncate max-w-md">
                            {feature.description}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600" style={{ width: `${columnWidths.project}px`, minWidth: `${MIN_COLUMN_WIDTH}px` }}>
                    {feature.project ? (
                      <AdaptiveListProjectChip
                        name={feature.project.name}
                        color={feature.project.color || '#6b7280'}
                      />
                    ) : (
                      '-'
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600" style={{ width: `${columnWidths.milestone}px`, minWidth: `${MIN_COLUMN_WIDTH}px` }}>
                    {effMilestone ? (
                      <MilestoneChip
                        name={effMilestone.name}
                        className="max-w-full truncate align-middle"
                      />
                    ) : (
                      '-'
                    )}
                  </td>
                  <td className="px-4 py-3 text-sm" style={{ width: `${columnWidths.costSprints}px`, minWidth: `${MIN_COLUMN_WIDTH}px` }}>
                    <span className={costClass}>{costShown}</span>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-600" style={{ width: `${columnWidths.dateAdded}px`, minWidth: `${MIN_COLUMN_WIDTH}px` }}>
                    {formatDateAdded(feature.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => handleEdit(feature)}
                        className="p-1 text-gray-500 hover:text-primary-600 hover:bg-gray-100 rounded"
                      >
                        <PencilIcon className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(feature.id)}
                        className="p-1 text-gray-500 hover:text-red-600 hover:bg-gray-100 rounded"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      <FeatureModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        feature={selectedFeatureForModal}
      />
    </div>
  )
}
