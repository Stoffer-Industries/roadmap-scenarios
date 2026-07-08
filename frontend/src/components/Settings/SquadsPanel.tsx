import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { PlusIcon, PencilIcon, TrashIcon, UserGroupIcon } from '@heroicons/react/24/outline'
import { squadsApi } from '../../api'
import type { Squad } from '../../types'
import SquadModal from './SquadModal'

export default function SquadsPanel() {
  const queryClient = useQueryClient()
  const [selectedSquad, setSelectedSquad] = useState<Squad | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)

  const { data: squads = [], isLoading } = useQuery({
    queryKey: ['squads'],
    queryFn: squadsApi.list,
  })

  const deleteMutation = useMutation({
    mutationFn: squadsApi.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['squads'] })
      queryClient.invalidateQueries({ queryKey: ['placements'] })
    },
  })

  const handleCreate = () => {
    setSelectedSquad(null)
    setIsModalOpen(true)
  }

  const handleEdit = (squad: Squad) => {
    setSelectedSquad(squad)
    setIsModalOpen(true)
  }

  const handleDelete = (id: string) => {
    if (confirm('Are you sure you want to delete this squad? All placements for this squad will be removed.')) {
      deleteMutation.mutate(id)
    }
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-gray-600">
          Manage squads (teams) that work on features. Each squad has a lane on the calendar view.
        </p>
        <button
          onClick={handleCreate}
          className="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
        >
          <PlusIcon className="w-5 h-5" />
          Add Squad
        </button>
      </div>

      <div className="flex-1 overflow-auto">
        {isLoading ? (
          <div className="flex items-center justify-center h-32">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600"></div>
          </div>
        ) : squads.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 text-gray-500">
            <p>No squads yet</p>
            <p className="text-sm">Create your first squad to get started</p>
          </div>
        ) : (
          <div className="grid gap-3 max-w-2xl">
            {squads.map((squad, index) => (
              <div
                key={squad.id}
                className="flex items-center justify-between p-4 bg-white rounded-lg border border-gray-200 hover:border-gray-300 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-gray-100 rounded-lg">
                    <UserGroupIcon className="w-5 h-5 text-gray-600" />
                  </div>
                  <div>
                    <span className="font-medium text-gray-900">{squad.name}</span>
                    <p className="text-sm text-gray-500">Lane {index + 1}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleEdit(squad)}
                    className="p-2 text-gray-500 hover:text-primary-600 hover:bg-gray-100 rounded-lg"
                  >
                    <PencilIcon className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(squad.id)}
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

      <SquadModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        squad={selectedSquad}
        nextOrder={squads.length}
      />
    </div>
  )
}
