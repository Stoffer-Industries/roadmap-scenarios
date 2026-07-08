import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { PlusIcon, PencilIcon, TrashIcon, CalendarDaysIcon } from '@heroicons/react/24/outline'
import { format, parseISO } from 'date-fns'
import { milestonesApi } from '../../api'
import type { ProjectMilestoneDueDate } from '../../types'
import { milestoneDueDateLabel } from '../../utils/milestoneDueDateLayout'
import DateModal from './DateModal'

function pairKey(projectId: string, milestoneId: string) {
  return `${projectId}:${milestoneId}`
}

function formatDueDate(iso: string) {
  try {
    return format(parseISO(iso), 'MMM d, yyyy')
  } catch {
    return iso
  }
}

export default function DatesPanel() {
  const queryClient = useQueryClient()
  const [selectedEntry, setSelectedEntry] = useState<ProjectMilestoneDueDate | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)

  const { data: dueDates = [], isLoading } = useQuery({
    queryKey: ['milestoneDueDates'],
    queryFn: milestonesApi.listDueDates,
  })

  const takenPairKeys = useMemo(
    () => new Set(dueDates.map((d) => pairKey(d.projectId, d.milestoneId))),
    [dueDates],
  )

  const deleteMutation = useMutation({
    mutationFn: milestonesApi.deleteDueDate,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['milestoneDueDates'] })
      queryClient.invalidateQueries({ queryKey: ['milestoneDueDatesCalendar'] })
    },
  })

  const handleCreate = () => {
    setSelectedEntry(null)
    setIsModalOpen(true)
  }

  const handleEdit = (entry: ProjectMilestoneDueDate) => {
    setSelectedEntry(entry)
    setIsModalOpen(true)
  }

  const handleDelete = (entry: ProjectMilestoneDueDate) => {
    const label = milestoneDueDateLabel(entry.project.name, entry.milestone.name)
    if (
      confirm(
        `Delete the due date for ${label} (${formatDueDate(entry.dueDate)})?`,
      )
    ) {
      deleteMutation.mutate(entry.id)
    }
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between mb-4 gap-4">
        <p className="text-sm text-gray-600">
          Set calendar due dates for a project and milestone pair. Each pair can have at most one
          date. Dates appear on the roadmap when milestone due dates are enabled.
        </p>
        <button
          type="button"
          onClick={handleCreate}
          data-testid="dates-add-button"
          className="shrink-0 flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
        >
          <PlusIcon className="w-5 h-5" />
          Add date
        </button>
      </div>

      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center h-32">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
          </div>
        ) : dueDates.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 text-gray-500">
            <CalendarDaysIcon className="w-10 h-10 mb-2 text-gray-300" />
            <p>No due dates yet</p>
            <p className="text-sm">Add a project and milestone pair with a target date</p>
          </div>
        ) : (
          <div className="grid gap-3 max-w-3xl">
            {dueDates.map((entry) => (
              <div
                key={entry.id}
                data-testid={`dates-entry-${entry.id}`}
                className="flex items-center justify-between p-4 bg-white rounded-lg border border-gray-200 hover:border-gray-300 transition-colors"
              >
                <div className="flex flex-col gap-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium text-white"
                      style={{ backgroundColor: entry.project.color }}
                    >
                      {milestoneDueDateLabel(entry.project.name, entry.milestone.name)}
                    </span>
                  </div>
                  <span className="text-sm font-medium text-gray-900">
                    {formatDueDate(entry.dueDate)}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-4">
                  <button
                    type="button"
                    onClick={() => handleEdit(entry)}
                    className="p-2 text-gray-500 hover:text-primary-600 hover:bg-gray-100 rounded-lg"
                    aria-label={`Edit ${entry.project.name} ${entry.milestone.name} due date`}
                  >
                    <PencilIcon className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(entry)}
                    className="p-2 text-gray-500 hover:text-red-600 hover:bg-gray-100 rounded-lg"
                    aria-label={`Delete ${entry.project.name} ${entry.milestone.name} due date`}
                  >
                    <TrashIcon className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <DateModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        dueDateEntry={selectedEntry}
        takenPairKeys={takenPairKeys}
      />
    </div>
  )
}
