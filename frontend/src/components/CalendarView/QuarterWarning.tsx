import { useState } from 'react'
import type { RoadmapSignal } from '@roadmap/shared'
import RoadmapSignalIcon from '../common/RoadmapSignalIcon'

export interface Warning {
  type: 'maintenance' | 'capacity' | 'deadline' | 'stabilization'
  message: string
  detail: string
  canFix: boolean
  onFix?: () => void
  signalId?: string
}

interface RoadmapSignalIndicatorProps {
  warnings: Warning[]
  isFixing?: boolean
  /** 'warning' (default): amber outline triangle. 'critical': filled red triangle. */
  variant?: 'warning' | 'critical'
}

export function roadmapSignalToWarning(signal: RoadmapSignal, onFix?: () => void): Warning {
  const type =
    signal.id === 'late_vs_milestone_due'
      ? 'deadline'
      : signal.id === 'stabilization_delivery'
        ? 'stabilization'
        : 'maintenance'
  return {
    type,
    message: signal.message,
    detail: signal.detail,
    canFix: signal.canFix ?? false,
    onFix,
    signalId: signal.id,
  }
}

export default function RoadmapSignalIndicator({
  warnings,
  isFixing,
  variant = 'warning',
}: RoadmapSignalIndicatorProps) {
  const [showTooltip, setShowTooltip] = useState(false)

  if (warnings.length === 0) return null

  const primarySignalId = warnings[0]?.signalId ?? warnings[0]?.type ?? 'warning'

  return (
    <div
      className="relative inline-flex items-center ml-1"
      data-testid={`roadmap-signal-${primarySignalId}`}
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      <RoadmapSignalIcon severity={variant} className="w-4 h-4 cursor-help" />

      {showTooltip && (
        <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 z-50">
          <div className="bg-gray-900 text-white text-xs rounded-lg shadow-lg p-3 min-w-[200px] max-w-[280px]">
            <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-gray-900 rotate-45" />

            <div className="space-y-2 relative">
              {warnings.map((warning, idx) => (
                <div key={idx} className={idx > 0 ? 'border-t border-gray-700 pt-2' : ''}>
                  <p className="font-medium text-amber-400">{warning.message}</p>
                  <p className="text-gray-300 mt-0.5">{warning.detail}</p>
                  {warning.canFix && warning.onFix && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        warning.onFix?.()
                      }}
                      disabled={isFixing}
                      className="mt-2 px-2 py-1 bg-amber-600 hover:bg-amber-700 disabled:bg-gray-600 text-white text-xs rounded transition-colors w-full"
                    >
                      {isFixing ? 'Fixing...' : 'Fix this'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** Backward-compatible alias */
export { RoadmapSignalIndicator as QuarterWarning }
