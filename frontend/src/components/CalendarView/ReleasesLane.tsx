import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { PlusIcon } from '@heroicons/react/24/outline'
import { scenariosApi } from '../../api'
import type { CalendarRelease } from '../../types'
import type { MilestoneDueDateLayoutItem } from '../../utils/milestoneDueDateLayout'
import MilestoneDueDateLineMarkers from './MilestoneDueDateLineMarkers'
import NowLineMarker from './NowLineMarker'
import ReleaseModal from './ReleaseModal'

interface ReleasesLaneProps {
  scenarioId: string
  readOnly?: boolean
  releases: CalendarRelease[]
  totalSprints: number
  sprintWidth: number
  laneHeight: number
  milestoneDueDateItems?: MilestoneDueDateLayoutItem[]
  nowCenterX?: number
}

export default function ReleasesLane({
  scenarioId,
  readOnly = false,
  releases,
  totalSprints,
  sprintWidth,
  laneHeight,
  milestoneDueDateItems = [],
  nowCenterX,
}: ReleasesLaneProps) {
  const queryClient = useQueryClient()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingRelease, setEditingRelease] = useState<CalendarRelease | null>(null)
  const [resizePreview, setResizePreview] = useState<{
    releaseId: string
    startSprint: number
    endSprint: number
  } | null>(null)

  const updateWindowsMutation = useMutation({
    mutationFn: (windows: { releaseId: string; startSprint: number; endSprint: number }[]) =>
      scenariosApi.updateReleaseWindows(scenarioId, { windows }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['calendar-releases', scenarioId] })
    },
  })

  const handleEditRelease = (release: CalendarRelease) => {
    setEditingRelease(release)
    setIsModalOpen(true)
  }

  const handleAddRelease = () => {
    setEditingRelease(null)
    setIsModalOpen(true)
  }

  const handleCloseModal = () => {
    setIsModalOpen(false)
    setEditingRelease(null)
  }

  const handleEdgePointerDown =
    (side: 'left' | 'right', release: CalendarRelease) => (e: React.PointerEvent) => {
      if (readOnly) return
      e.preventDefault()
      e.stopPropagation()
      const startX = e.clientX
      let lastStart = release.startSprint
      let lastEnd = release.endSprint
      setResizePreview({
        releaseId: release.id,
        startSprint: lastStart,
        endSprint: lastEnd,
      })

      document.body.style.cursor = 'ew-resize'

      const onMove = (ev: PointerEvent) => {
        const deltaSprints = Math.round((ev.clientX - startX) / sprintWidth)
        if (side === 'right') {
          lastEnd = Math.max(
            release.startSprint + 1,
            Math.min(totalSprints, release.endSprint + deltaSprints),
          )
          lastStart = release.startSprint
        } else {
          lastStart = Math.max(
            0,
            Math.min(release.endSprint - 1, release.startSprint + deltaSprints),
          )
          lastEnd = release.endSprint
        }
        setResizePreview({
          releaseId: release.id,
          startSprint: lastStart,
          endSprint: lastEnd,
        })
      }

      const onUp = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
        document.body.style.cursor = ''
        setResizePreview(null)
        if (lastStart !== release.startSprint || lastEnd !== release.endSprint) {
          updateWindowsMutation.mutate([
            { releaseId: release.id, startSprint: lastStart, endSprint: lastEnd },
          ])
        }
      }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    }

  const lastReleaseEndSprint =
    releases.length > 0 ? Math.max(...releases.map(r => r.endSprint)) : 0

  return (
    <>
      <div className="flex border-b border-gray-200">
        {/* Lane label - sticky */}
        <div 
          className="w-[150px] flex-shrink-0 px-4 flex items-center justify-between border-r border-gray-200 bg-emerald-50 sticky left-0 z-20"
          style={{ height: laneHeight }}
        >
          <span className="font-medium text-emerald-800 text-sm">Releases</span>
          <button
            onClick={handleAddRelease}
            className="p-1 text-emerald-600 hover:text-emerald-800 hover:bg-emerald-100 rounded"
            title="Add release"
          >
            <PlusIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Timeline area */}
        <div 
          className="relative flex-1"
          style={{ 
            width: totalSprints * sprintWidth,
            height: laneHeight,
          }}
        >
          {/* Sprint grid lines with alternating quarter backgrounds */}
          <div className="absolute inset-0 flex">
            {Array.from({ length: totalSprints }).map((_, i) => {
              const quarterIndex = Math.floor(i / 6)
              const isOddQuarter = quarterIndex % 2 === 1
              return (
                <div
                  key={i}
                  className={`border-r ${isOddQuarter ? 'bg-gray-100 border-white' : 'bg-white border-gray-200'}`}
                  style={{ width: sprintWidth }}
                />
              )
            })}
          </div>

          <MilestoneDueDateLineMarkers items={milestoneDueDateItems} />
          {nowCenterX != null && <NowLineMarker centerX={nowCenterX} />}

          {/* Releases */}
          {releases.map(release => {
            const preview =
              resizePreview?.releaseId === release.id
                ? resizePreview
                : null
            const startSprint = preview?.startSprint ?? release.startSprint
            const endSprint = preview?.endSprint ?? release.endSprint
            const width = (endSprint - startSprint) * sprintWidth
            const left = startSprint * sprintWidth

            return (
              <div
                key={release.id}
                className="absolute top-2 bottom-2 rounded-lg shadow-sm border-2 flex items-center justify-center group z-[5]"
                style={{
                  left,
                  width,
                  backgroundColor: `${release.color}20`,
                  borderColor: release.color,
                }}
                title={`${release.name} (Sprint ${startSprint} – ${endSprint})${
                  release.hasScenarioOverride ? ' — scenario window' : ''
                }`}
              >
                {!readOnly && (
                  <>
                    <div
                      className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize z-10 hover:bg-black/10 rounded-l-lg touch-none"
                      onPointerDown={handleEdgePointerDown('left', release)}
                    />
                    <div
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize z-10 hover:bg-black/10 rounded-r-lg touch-none"
                      onPointerDown={handleEdgePointerDown('right', release)}
                    />
                  </>
                )}
                <button
                  type="button"
                  className="font-medium text-sm px-2 truncate min-w-0 flex-1 cursor-pointer hover:opacity-90"
                  style={{ color: release.color }}
                  onClick={() => handleEditRelease(release)}
                >
                  {release.name}
                </button>
              </div>
            )
          })}
        </div>
      </div>

      <ReleaseModal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        release={editingRelease}
        scenarioId={scenarioId}
        editReleaseWindowsInScenario={!readOnly}
        lastReleaseEndSprint={lastReleaseEndSprint}
        onSaved={() => {
          queryClient.invalidateQueries({ queryKey: ['calendar-releases', scenarioId] })
        }}
      />
    </>
  )
}
