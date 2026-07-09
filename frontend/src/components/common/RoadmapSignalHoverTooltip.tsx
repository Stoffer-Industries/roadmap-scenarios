import { useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import type { RoadmapSignal, RoadmapSignalSeverity } from '@roadmap/shared'

const MESSAGE_COLOR: Record<RoadmapSignalSeverity, string> = {
  critical: 'text-red-400',
  warning: 'text-amber-400',
}

interface RoadmapSignalHoverTooltipProps {
  signals: RoadmapSignal[]
  children: ReactNode
  className?: string
  /** Tooltip placement relative to trigger. */
  align?: 'center' | 'right'
  onFix?: (signal: RoadmapSignal) => void
  isFixing?: boolean
}

export default function RoadmapSignalHoverTooltip({
  signals,
  children,
  className,
  align = 'center',
  onFix,
  isFixing,
}: RoadmapSignalHoverTooltipProps) {
  const triggerRef = useRef<HTMLDivElement>(null)
  const [showTooltip, setShowTooltip] = useState(false)
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null)

  if (signals.length === 0) return <>{children}</>

  const updatePosition = () => {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    setPosition({
      top: rect.bottom + 8,
      left: align === 'right' ? rect.right : rect.left + rect.width / 2,
    })
  }

  const handleMouseEnter = () => {
    updatePosition()
    setShowTooltip(true)
  }

  const handleMouseLeave = () => {
    setShowTooltip(false)
  }

  const tooltip =
    showTooltip && position ? (
      <div
        className={clsx(
          'fixed z-[100] -translate-y-0',
          align === 'right' ? '-translate-x-full' : '-translate-x-1/2',
        )}
        style={{ top: position.top, left: position.left }}
      >
        <div className="relative min-w-[200px] max-w-[280px] rounded-lg bg-gray-900 p-3 text-xs text-white shadow-lg">
          {align === 'center' && (
            <div className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-gray-900" />
          )}

          <div className="relative space-y-2">
            {signals.map((signal, idx) => (
              <div key={`${signal.id}-${signal.targetKey}`} className={idx > 0 ? 'border-t border-gray-700 pt-2' : ''}>
                <p className={clsx('font-medium', MESSAGE_COLOR[signal.severity])}>{signal.message}</p>
                <p className="mt-0.5 text-gray-300">{signal.detail}</p>
                {signal.canFix && onFix && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onFix(signal)
                    }}
                    disabled={isFixing}
                    className="mt-2 w-full rounded bg-amber-600 px-2 py-1 text-xs text-white transition-colors hover:bg-amber-700 disabled:bg-gray-600"
                  >
                    {isFixing ? 'Fixing...' : 'Fix this'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    ) : null

  return (
    <>
      <div
        ref={triggerRef}
        className={className}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        {children}
      </div>
      {tooltip ? createPortal(tooltip, document.body) : null}
    </>
  )
}
