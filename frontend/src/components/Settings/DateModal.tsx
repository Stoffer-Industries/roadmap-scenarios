import { Fragment, useEffect, useMemo, useState } from 'react'
import { Dialog, Transition } from '@headlessui/react'
import { XMarkIcon } from '@heroicons/react/24/outline'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { milestonesApi, projectsApi } from '../../api'
import type { ProjectMilestoneDueDate } from '../../types'

interface DateModalProps {
  isOpen: boolean
  onClose: () => void
  dueDateEntry: ProjectMilestoneDueDate | null
  takenPairKeys: Set<string>
}

function pairKey(projectId: string, milestoneId: string) {
  return `${projectId}:${milestoneId}`
}

export default function DateModal({
  isOpen,
  onClose,
  dueDateEntry,
  takenPairKeys,
}: DateModalProps) {
  const queryClient = useQueryClient()
  const isEditing = !!dueDateEntry

  const [formData, setFormData] = useState({
    projectId: '',
    milestoneId: '',
    dueDate: '',
  })
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const { data: projects = [] } = useQuery({
    queryKey: ['projects'],
    queryFn: projectsApi.list,
    enabled: isOpen,
  })

  const { data: milestones = [] } = useQuery({
    queryKey: ['milestones'],
    queryFn: milestonesApi.list,
    enabled: isOpen,
  })

  const availableMilestones = useMemo(() => {
    if (isEditing) return milestones
    if (!formData.projectId) return milestones
    return milestones.filter(
      (m) => !takenPairKeys.has(pairKey(formData.projectId, m.id)),
    )
  }, [formData.projectId, isEditing, milestones, takenPairKeys])

  const availableProjects = useMemo(() => {
    if (isEditing) return projects
    return projects.filter((p) =>
      milestones.some((m) => !takenPairKeys.has(pairKey(p.id, m.id))),
    )
  }, [isEditing, milestones, projects, takenPairKeys])

  useEffect(() => {
    if (!isOpen) return
    setErrorMessage(null)
    if (dueDateEntry) {
      setFormData({
        projectId: dueDateEntry.projectId,
        milestoneId: dueDateEntry.milestoneId,
        dueDate: dueDateEntry.dueDate,
      })
    } else {
      setFormData({
        projectId: '',
        milestoneId: '',
        dueDate: '',
      })
    }
  }, [dueDateEntry, isOpen])

  useEffect(() => {
    if (isEditing || !formData.projectId) return
    if (
      formData.milestoneId &&
      takenPairKeys.has(pairKey(formData.projectId, formData.milestoneId))
    ) {
      setFormData((prev) => ({ ...prev, milestoneId: '' }))
    }
  }, [formData.projectId, formData.milestoneId, isEditing, takenPairKeys])

  const invalidateDueDates = () => {
    queryClient.invalidateQueries({ queryKey: ['milestoneDueDates'] })
    queryClient.invalidateQueries({ queryKey: ['milestoneDueDatesCalendar'] })
  }

  const createMutation = useMutation({
    mutationFn: milestonesApi.createDueDate,
    onSuccess: () => {
      invalidateDueDates()
      onClose()
    },
    onError: (err: Error) => setErrorMessage(err.message),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, dueDate }: { id: string; dueDate: string }) =>
      milestonesApi.updateDueDate(id, { dueDate }),
    onSuccess: () => {
      invalidateDueDates()
      onClose()
    },
    onError: (err: Error) => setErrorMessage(err.message),
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    if (!formData.dueDate.trim()) {
      setErrorMessage('Due date is required')
      return
    }

    if (isEditing) {
      updateMutation.mutate({ id: dueDateEntry.id, dueDate: formData.dueDate })
    } else {
      if (!formData.projectId || !formData.milestoneId) {
        setErrorMessage('Project and milestone are required')
        return
      }
      createMutation.mutate({
        projectId: formData.projectId,
        milestoneId: formData.milestoneId,
        dueDate: formData.dueDate,
      })
    }
  }

  const isPending = createMutation.isPending || updateMutation.isPending
  const canSubmit =
    formData.dueDate.trim() &&
    (isEditing || (formData.projectId && formData.milestoneId))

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
              <Dialog.Panel className="w-full max-w-lg transform overflow-hidden rounded-2xl bg-white p-6 shadow-xl transition-all">
                <div className="flex items-center justify-between mb-4">
                  <Dialog.Title className="text-lg font-medium text-gray-900">
                    {isEditing ? 'Edit date' : 'Create date'}
                  </Dialog.Title>
                  <button
                    type="button"
                    onClick={onClose}
                    className="p-1 text-gray-400 hover:text-gray-600 rounded"
                  >
                    <XMarkIcon className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Project *
                    </label>
                    <select
                      value={formData.projectId}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          projectId: e.target.value,
                          milestoneId: isEditing ? prev.milestoneId : '',
                        }))
                      }
                      disabled={isEditing}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 disabled:bg-gray-100 disabled:text-gray-600"
                      required={!isEditing}
                    >
                      <option value="">Select project</option>
                      {availableProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Milestone *
                    </label>
                    <select
                      value={formData.milestoneId}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, milestoneId: e.target.value }))
                      }
                      disabled={isEditing || (!isEditing && !formData.projectId)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 disabled:bg-gray-100 disabled:text-gray-600"
                      required={!isEditing}
                    >
                      <option value="">Select milestone</option>
                      {(isEditing ? milestones : availableMilestones).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      Due date *
                    </label>
                    <input
                      type="date"
                      value={formData.dueDate}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, dueDate: e.target.value }))
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-500 mb-1">
                      Jira link
                    </label>
                    <input
                      type="url"
                      disabled
                      value=""
                      placeholder="https://… (coming soon)"
                      title="Jira integration coming soon"
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-gray-50 text-gray-400 cursor-not-allowed"
                    />
                    <p className="mt-1 text-xs text-gray-400">
                      Link milestones in Jira from here in a future release.
                    </p>
                  </div>

                  {errorMessage && (
                    <p className="text-sm text-red-600" role="alert">
                      {errorMessage}
                    </p>
                  )}

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isPending || !canSubmit}
                      data-testid="date-modal-submit"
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
