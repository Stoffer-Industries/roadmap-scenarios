import clsx from 'clsx'
import type { RoadmapSignalSeverity } from '@roadmap/shared'
import criticalIcon from '@/assets/roadmap-signal-critical.png'
import warningIcon from '@/assets/roadmap-signal-warning.png'

const ICON_BY_SEVERITY: Record<RoadmapSignalSeverity, string> = {
  critical: criticalIcon,
  warning: warningIcon,
}

interface RoadmapSignalIconProps {
  severity: RoadmapSignalSeverity
  className?: string
}

export default function RoadmapSignalIcon({ severity, className }: RoadmapSignalIconProps) {
  return (
    <img
      src={ICON_BY_SEVERITY[severity]}
      alt=""
      aria-hidden
      draggable={false}
      className={clsx('object-contain flex-shrink-0 select-none', className)}
    />
  )
}
