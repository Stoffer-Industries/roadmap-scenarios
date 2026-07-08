import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { PlusIcon, PencilIcon, TrashIcon, FlagIcon } from '@heroicons/react/24/outline'
import { milestonesApi } from '../../api'
import type { Milestone } from '../../types'
import MilestoneModal from './MilestoneModal'

export default function MilestonesPanel() {
  const queryClient = useQueryClient()
  const [selectedMilestone, setSelectedMilestone] = useState<Milestone | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)

  const { data: milestones = [], isLoading } = useQuery({
    queryKey: ['milestones'],
    queryFn: milestonesApi.list,
  })

  const deleteMutation = useMutation({
    mutationFn: milestonesApi.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['milestones'] })
      queryClient.invalidateQueries({ queryKey: ['features'] })
    },
  })

  const handleCreate = () => {
    setSelectedMilestone(null)
    setIsModalOpen(true)
  }

  const handleEdit = (milestone: Milestone) => {
    setSelectedMilestone(milestone)
    setIsModalOpen(true)
  }

  const handleDelete = (id: string) => {
    if (confirm('Are you sure you want to delete this milestone? Features will be unassigned from it.')) {
      deleteMutation.mutate(id)
    }
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-gray-600">
          Manage milestones to track delivery targets. Features can be assigned to milestones.
        </p>
        <button
          onClick={handleCreate}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
        >
          <PlusIcon className="w-5 h-5" />
          Add Milestone
        </button>
      </div>

      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center h-32">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
          </div>
        ) : milestones.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 text-gray-500">
            <p>No milestones yet</p>
            <p className="text-sm">Create your first milestone to get started</p>
          </div>
        ) : (
          <div className="grid gap-3 max-w-2xl">
            {milestones.map((milestone) => (
              <div
                key={milestone.id}
                className="flex items-center justify-between p-4 bg-white rounded-lg border border-gray-200 hover:border-gray-300 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="w-6 h-6 rounded-full border border-gray-300 bg-gray-50 flex items-center justify-center">
                    <FlagIcon className="w-3 h-3 text-gray-500" />
                  </div>
                  <span className="font-medium text-gray-900">{milestone.name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleEdit(milestone)}
                    className="p-2 text-gray-500 hover:text-primary-600 hover:bg-gray-100 rounded-lg"
                  >
                    <PencilIcon className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(milestone.id)}
                    className="p-2 text-gray-500 hover:text-red-600 hover:bg-gray-100 rounded-lg"
                  >
                    <TrashIcon className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <MilestoneModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        milestone={selectedMilestone}
      />
    </div>
  )
}
