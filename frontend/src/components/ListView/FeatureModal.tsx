import { Fragment, useEffect, useState } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { featuresApi, projectsApi, milestonesApi, scenariosApi } from '../../api'
import { isPerScenarioFieldLockedOnBaseline } from '../../constants/perScenarioFeatureFields'
import { useSelectedScenarioIsDefault } from '../../hooks/useSelectedScenarioIsDefault'
import { useAppStore } from '../../store'
import { effectiveAllowStabilizationDelivery } from '@roadmap/shared'
import type { Feature, CreateFeatureRequest, UpdateFeatureRequest } from '../../types'

interface FeatureModalProps {
  isOpen: boolean
  onClose: () => void
  feature: Feature | null
}

export default function FeatureModal({ isOpen, onClose, feature }: FeatureModalProps) {
  const queryClient = useQueryClient()
  const isEditing = !!feature
  const { currentScenarioId } = useAppStore()

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    projectId: '',
    milestoneId: '',
    costSprints: 1,
    allowStabilizationDelivery: false,
  })
  const [costTouched, setCostTouched] = useState(false)
  const [milestoneTouched, setMilestoneTouched] = useState(false)
  const [costInput, setCostInput] = useState('1')
  const [costError, setCostError] = useState<string | null>(null)

  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: projectsApi.list,
  })

  const { data: milestones = [] } = useQuery({
    queryKey: ['milestones'],
    queryFn: milestonesApi.list,
  })

  const selectedScenarioIsDefault = useSelectedScenarioIsDefault()

  const { data: scenarioPlacements = [] } = useQuery({
    queryKey: ['placements', currentScenarioId],
    queryFn: () =>
      currentScenarioId ? scenariosApi.getPlacements(currentScenarioId) : Promise.resolve([]),
    enabled: !!currentScenarioId,
  })

  const { data: stabilizationOverrides = [] } = useQuery({
    queryKey: ['featureStabilizationOverrides', currentScenarioId],
    queryFn: () =>
      currentScenarioId
        ? scenariosApi.getFeatureStabilizationOverrides(currentScenarioId)
        : Promise.resolve([]),
    enabled: !!currentScenarioId,
  })

  const featurePlacedInCurrentScenario = !!feature && scenarioPlacements.some(p => p.featureId === feature.id)

  const costLockedOnBaseline =
    isEditing &&
    isPerScenarioFieldLockedOnBaseline('costSprints', {
      isDefaultScenario: selectedScenarioIsDefault,
      featurePlacedInCurrentScenario,
    })

  const milestoneLockedOnBaseline =
    isEditing &&
    isPerScenarioFieldLockedOnBaseline('milestone', {
      isDefaultScenario: selectedScenarioIsDefault,
      featurePlacedInCurrentScenario,
    })

  // Baseline has no storage for this flag when unplaced (overrides are branch-only), and
  // placed baseline values are read-only — disable for the whole default scenario.
  const stabilizationLockedOnBaseline = selectedScenarioIsDefault

  const canSetMilestoneOnCreate = !!currentScenarioId && !selectedScenarioIsDefault
  const canSetStabilizationOnCreate = !!currentScenarioId && !selectedScenarioIsDefault
  const showMilestoneField = isEditing || canSetMilestoneOnCreate

  useEffect(() => {
    if (feature) {
      const placement = scenarioPlacements.find(p => p.featureId === feature.id)
      const stabilizationOverride = stabilizationOverrides.find(o => o.featureId === feature.id)
      const effectiveStabilization = effectiveAllowStabilizationDelivery(
        placement,
        stabilizationOverride,
      )
      setFormData({
        title: feature.title,
        description: feature.description || '',
        projectId: feature.projectId || '',
        milestoneId: feature.milestoneId || '',
        costSprints: feature.costSprints,
        allowStabilizationDelivery: effectiveStabilization,
      })
      setCostInput(String(feature.costSprints))
    } else {
      setFormData({
        title: '',
        description: '',
        projectId: '',
        milestoneId: '',
        costSprints: 1,
        allowStabilizationDelivery: false,
      })
      setCostInput('1')
    }
    setCostTouched(false)
    setMilestoneTouched(false)
    setCostError(null)
  }, [feature, isOpen, scenarioPlacements, stabilizationOverrides])

  const createMutation = useMutation({
    mutationFn: (data: CreateFeatureRequest) => featuresApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['features'] })
      if (currentScenarioId) {
        queryClient.invalidateQueries({ queryKey: ['featureMilestoneOverrides', currentScenarioId] })
        queryClient.invalidateQueries({ queryKey: ['featureStabilizationOverrides', currentScenarioId] })
      }
      onClose()
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateFeatureRequest }) =>
      featuresApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['features'] })
      if (currentScenarioId) {
        queryClient.invalidateQueries({ queryKey: ['placements', currentScenarioId] })
        queryClient.invalidateQueries({ queryKey: ['featureMilestoneOverrides', currentScenarioId] })
        queryClient.invalidateQueries({ queryKey: ['featureStabilizationOverrides', currentScenarioId] })
      } else {
        queryClient.invalidateQueries({ queryKey: ['placements'] })
      }
      onClose()
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    const parsedCost = Number.parseInt(costInput, 10)
    if (!costLockedOnBaseline) {
      const isIntegerString = /^\d+$/.test(costInput.trim())
      const isCostValid = isIntegerString && parsedCost >= 1 && parsedCost <= 24
      if (!isCostValid) {
        setCostError('Cost must be an integer between 1 and 24.')
        return
      }
      setCostError(null)
    } else {
      setCostError(null)
    }

    if (isEditing) {
      // When editing, send null explicitly to clear optional fields
      const includeCost =
        !costLockedOnBaseline && costTouched
      const includeMilestone = !milestoneLockedOnBaseline && milestoneTouched
      const data = {
        title: formData.title,
        description: formData.description || null,
        projectId: formData.projectId || null,
        ...(includeMilestone ? { milestoneId: formData.milestoneId || null } : {}),
        ...(includeCost ? { costSprints: parsedCost } : {}),
        ...(stabilizationLockedOnBaseline
          ? {}
          : { allowStabilizationDelivery: formData.allowStabilizationDelivery }),
        ...(currentScenarioId ? { scenarioId: currentScenarioId } : {}),
      }
      updateMutation.mutate({ id: feature.id, data })
    } else {
      // When creating, undefined means "don't include this field"
      const data = {
        title: formData.title,
        description: formData.description || undefined,
        projectId: formData.projectId || undefined,
        milestoneId: canSetMilestoneOnCreate ? formData.milestoneId || undefined : undefined,
        costSprints: parsedCost,
        ...(canSetStabilizationOnCreate
          ? { allowStabilizationDelivery: formData.allowStabilizationDelivery }
          : {}),
        ...(currentScenarioId ? { scenarioId: currentScenarioId } : {}),
      }
      createMutation.mutate(data)
    }
  }

  const isPending = createMutation.isPending || updateMutation.isPending

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-50" onClose={onClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black bg-opacity-25" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel className="w-full max-w-md transform overflow-hidden rounded-2xl bg-white p-6 shadow-xl transition-all" data-testid="feature-modal">
                <div className="flex items-center justify-between mb-4">
                  <Dialog.Title className="text-lg font-medium text-gray-900">
                    {isEditing ? 'Edit Feature' : 'Create Feature'}
                  </Dialog.Title>
                  <button
                    onClick={onClose}
                    className="p-1 text-gray-400 hover:text-gray-600 rounded"
                  >
                    <XMarkIcon className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Title *
                    </label>
                    <input
                      type="text"
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Description
                    </label>
                    <textarea
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      rows={3}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Project
                    </label>
                    <select
                      value={formData.projectId}
                      onChange={(e) => setFormData({ ...formData, projectId: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                    >
                      <option value="">No project</option>
                      {projects.map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {showMilestoneField ? (
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Milestone
                      </label>
                      <select
                        value={formData.milestoneId}
                        onChange={(e) => {
                          setMilestoneTouched(true)
                          setFormData({ ...formData, milestoneId: e.target.value })
                        }}
                        disabled={milestoneLockedOnBaseline}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 disabled:bg-gray-50 disabled:text-gray-600 disabled:cursor-not-allowed"
                      >
                        <option value="">No milestone</option>
                        {milestones.map((milestone) => (
                          <option key={milestone.id} value={milestone.id}>
                            {milestone.name}
                          </option>
                        ))}
                      </select>
                      {milestoneLockedOnBaseline ? (
                        <p className="mt-1 text-xs text-amber-800">
                          Milestone is per scenario for placed features on the baseline. Switch to a branch
                          scenario in the header to assign a different milestone for this roadmap.
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Cost (Sprints){!costLockedOnBaseline ? ' *' : ''}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      data-testid="feature-cost-sprints-input"
                      value={costInput}
                      onChange={(e) => {
                        setCostTouched(true)
                        setCostError(null)
                        setCostInput(e.target.value)
                      }}
                      disabled={costLockedOnBaseline}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 disabled:bg-gray-50 disabled:text-gray-600 disabled:cursor-not-allowed"
                      required={!costLockedOnBaseline}
                    />
                    {costError && (
                      <p className="mt-1 text-xs text-red-600">{costError}</p>
                    )}
                    {costLockedOnBaseline ? (
                      <p className="mt-1 text-xs text-amber-800">
                        Roadmap cost is per scenario for placed features on the baseline. Switch to a branch
                        scenario in the header to edit calendar width.
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-gray-500">
                        1 sprint = 2 weeks. This determines the feature size on the calendar.
                      </p>
                    )}
                  </div>

                  <div className="flex items-start gap-2">
                    <input
                      id="allow-stabilization-delivery"
                      type="checkbox"
                      data-testid="feature-allow-stabilization-delivery"
                      checked={formData.allowStabilizationDelivery}
                      disabled={stabilizationLockedOnBaseline}
                      onChange={(e) =>
                        setFormData({ ...formData, allowStabilizationDelivery: e.target.checked })
                      }
                      className="mt-1 h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500 disabled:opacity-50"
                    />
                    <div>
                      <label htmlFor="allow-stabilization-delivery" className="block text-sm font-medium text-gray-700">
                        Allow completion during stabilization
                      </label>
                      <p className="mt-0.5 text-xs text-gray-500">
                        Feature may finish after the release start sprint and still ship on that release for the
                        selected scenario. Shown as a roadmap risk when scheduled in the stabilization window.
                      </p>
                      {stabilizationLockedOnBaseline ? (
                        <p className="mt-1 text-xs text-amber-800">
                          Stabilization delivery is per scenario and cannot be edited on the baseline. Switch to a
                          branch scenario in the header to change it.
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-4">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isPending}
                      className="px-4 py-2 text-sm font-medium text-white bg-primary-600 hover:bg-primary-700 rounded-lg disabled:opacity-50"
                    >
                      {isPending ? 'Saving...' : isEditing ? 'Update' : 'Create'}
                    </button>
                  </div>
                </form>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  )
}
