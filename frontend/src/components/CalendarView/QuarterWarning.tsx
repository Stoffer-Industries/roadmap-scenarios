import { useState } from 'react'
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline'
import { ExclamationTriangleIcon as ExclamationTriangleSolidIcon } from '@heroicons/react/24/solid'

export interface Warning {
  type: 'maintenance' | 'capacity' | 'deadline' // Extensible for future warning types
  message: string
  detail: string
  canFix: boolean
  onFix?: () => void
}

interface QuarterWarningProps {
  warnings: Warning[]
  isFixing?: boolean
  /** 'warning' (default): amber outline triangle. 'critical': filled red triangle with a white mark. */
  variant?: 'warning' | 'critical'
}

export default function QuarterWarning({ warnings, isFixing, variant = 'warning' }: QuarterWarningProps) {
  const [showTooltip, setShowTooltip] = useState(false)

  if (warnings.length === 0) return null

  const Icon = variant === 'critical' ? ExclamationTriangleSolidIcon : ExclamationTriangleIcon
  const iconColor = variant === 'critical' ? 'text-red-600' : 'text-amber-500'

  return (
    <div 
      className="relative inline-flex items-center ml-1"
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      <Icon className={`w-4 h-4 ${iconColor} cursor-help`} />
      
      {/* Tooltip */}
      {showTooltip && (
        <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 z-50">
          <div className="bg-gray-900 text-white text-xs rounded-lg shadow-lg p-3 min-w-[200px] max-w-[280px]">
            {/* Arrow */}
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
