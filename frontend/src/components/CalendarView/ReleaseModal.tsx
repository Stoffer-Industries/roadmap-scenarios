import { useState, useEffect } from 'react'
import { Dialog } from '@headlessui/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { releasesApi, scenariosApi } from '../../api'
import type { CalendarRelease } from '../../types'
import { formatSprintDeployLabel } from '@roadmap/shared'

interface ReleaseModalProps {
  isOpen: boolean
  onClose: () => void
  release: CalendarRelease | null
  scenarioId?: string
  /** When true, sprint fields update this scenario's window override (not the global train). */
  editReleaseWindowsInScenario?: boolean
  lastReleaseEndSprint?: number
  /** Called after create/update/delete so parents can refresh scenario-specific data. */
  onSaved?: () => void
}

const PRESET_COLORS = [
  '#10b981', // emerald
  '#3b82f6', // blue
  '#8b5cf6', // violet
  '#f59e0b', // amber
  '#ef4444', // red
  '#ec4899', // pink
  '#06b6d4', // cyan
  '#84cc16', // lime
]

export default function ReleaseModal({
  isOpen,
  onClose,
  release,
  scenarioId,
  editReleaseWindowsInScenario = false,
  lastReleaseEndSprint = 0,
  onSaved,
}: ReleaseModalProps) {
  const queryClient = useQueryClient()
  const isEditing = !!release

  const [name, setName] = useState('')
  const [startSprint, setStartSprint] = useState(0)
  const [endSprint, setEndSprint] = useState(4)
  const [color, setColor] = useState('#10b981')

  useEffect(() => {
    if (isOpen) {
      if (release) {
        setName(release.name)
        setStartSprint(release.startSprint)
        setEndSprint(release.endSprint)
        setColor(release.color)
      } else {
        // Default to next 4-sprint release cycle, starting after the last release
        const defaultStart = lastReleaseEndSprint
        setName('')
        setStartSprint(defaultStart)
        setEndSprint(defaultStart + 4)
        setColor('#10b981')
      }
    }
  }, [isOpen, release, lastReleaseEndSprint])

  const createMutation = useMutation({
    mutationFn: () => releasesApi.create({ name, startSprint, endSprint, color }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['releases'] })
      onSaved?.()
      onClose()
    },
  })

  const updateMutation = useMutation({
    mutationFn: async () => {
      const releaseId = release!.id
      if (editReleaseWindowsInScenario && scenarioId) {
        await Promise.all([
          releasesApi.update(releaseId, { name, color }),
          scenariosApi.updateReleaseWindows(scenarioId, {
            windows: [{ releaseId, startSprint, endSprint }],
          }),
        ])
      } else {
        await releasesApi.update(releaseId, { name, startSprint, endSprint, color })
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['releases'] })
      if (scenarioId) {
        queryClient.invalidateQueries({ queryKey: ['calendar-releases', scenarioId] })
      }
      onSaved?.()
      onClose()
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => releasesApi.delete(release!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['releases'] })
      onSaved?.()
      onClose()
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return

    if (isEditing) {
      updateMutation.mutate()
    } else {
      createMutation.mutate()
    }
  }

  const isPending = createMutation.isPending || updateMutation.isPending

  return (
    <Dialog open={isOpen} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <Dialog.Panel className="mx-auto max-w-md w-full rounded-xl bg-white p-6 shadow-xl">
          <Dialog.Title className="text-lg font-medium text-gray-900 mb-4">
            {isEditing ? 'Edit Release' : 'Add Release'}
          </Dialog.Title>

          {editReleaseWindowsInScenario && isEditing && (
            <p className="text-sm text-gray-600 mb-4">
              Sprint window applies to this scenario only. Name and color are shared across all scenarios.
            </p>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Release Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., v2.0, Q1 Release"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                autoFocus
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Start Sprint
                </label>
                <input
                  type="number"
                  min="0"
                  max="47"
                  value={startSprint}
                  onChange={(e) => setStartSprint(Math.max(0, parseInt(e.target.value) || 0))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                />
                <p className="text-xs text-gray-500 mt-1">{formatSprintDeployLabel(startSprint)}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  End Sprint
                </label>
                <input
                  type="number"
                  min={startSprint + 1}
                  max="48"
                  value={endSprint}
                  onChange={(e) => setEndSprint(Math.max(startSprint + 1, parseInt(e.target.value) || startSprint + 1))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                />
                <p className="text-xs text-gray-500 mt-1">{formatSprintDeployLabel(endSprint)}</p>
              </div>
            </div>

            <div>
              <p className="text-sm text-gray-600 mb-2">
                Duration: <span className="font-medium">{endSprint - startSprint} sprints</span> ({(endSprint - startSprint) * 2} weeks)
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Color
              </label>
              <div className="flex flex-wrap gap-2">
                {PRESET_COLORS.map((presetColor) => (
                  <button
                    key={presetColor}
                    type="button"
                    onClick={() => setColor(presetColor)}
                    className={`w-8 h-8 rounded-full border-2 transition-transform ${
                      color === presetColor ? 'border-gray-900 scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: presetColor }}
                  />
                ))}
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="w-8 h-8 rounded-full cursor-pointer"
                />
              </div>
            </div>

            <div className="flex justify-between pt-4">
              <div>
                {isEditing && (
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate()}
                    disabled={deleteMutation.isPending}
                    className="px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 rounded-lg disabled:opacity-50"
                  >
                    {deleteMutation.isPending ? 'Deleting...' : 'Delete'}
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!name.trim() || isPending}
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
                >
                  {isPending ? 'Saving...' : isEditing ? 'Save' : 'Create'}
                </button>
              </div>
            </div>
          </form>
        </Dialog.Panel>
      </div>
    </Dialog>
  )
}
