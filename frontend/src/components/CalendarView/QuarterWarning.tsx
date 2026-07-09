import type { RoadmapSignal } from '@roadmap/shared'
import RoadmapSignalHoverTooltip from '../common/RoadmapSignalHoverTooltip'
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

function warningsToSignals(warnings: Warning[]): RoadmapSignal[] {
  return warnings.map((warning, idx) => ({
    id:
      warning.signalId === 'late_vs_milestone_due'
        ? 'late_vs_milestone_due'
        : warning.signalId === 'stabilization_delivery'
          ? 'stabilization_delivery'
          : 'maintenance_capacity_shortfall',
    scope: warning.type === 'deadline' ? 'milestone_group' : warning.type === 'stabilization' ? 'feature' : 'quarter',
    targetKey: `${warning.type}-${idx}`,
    severity: warning.type === 'deadline' ? 'critical' : 'warning',
    message: warning.message,
    detail: warning.detail,
    canFix: warning.canFix,
  }))
}

export default function RoadmapSignalIndicator({
  warnings,
  isFixing,
  variant = 'warning',
}: RoadmapSignalIndicatorProps) {
  if (warnings.length === 0) return null

  const primarySignalId = warnings[0]?.signalId ?? warnings[0]?.type ?? 'warning'
  const signals = warningsToSignals(warnings)

  return (
    <RoadmapSignalHoverTooltip
      signals={signals}
      isFixing={isFixing}
      onFix={
        warnings.some((w) => w.canFix && w.onFix)
          ? () => warnings.find((w) => w.canFix && w.onFix)?.onFix?.()
          : undefined
      }
      className="relative ml-1 inline-flex items-center"
    >
      <span data-testid={`roadmap-signal-${primarySignalId}`}>
        <RoadmapSignalIcon severity={variant} className="h-4 w-4 cursor-help" />
      </span>
    </RoadmapSignalHoverTooltip>
  )
}

/** Backward-compatible alias */
export { RoadmapSignalIndicator as QuarterWarning }
