import clsx from 'clsx'
import type { CSSProperties } from 'react'
import {
  primaryRoadmapSignal,
  ROADMAP_SIGNAL_COLORS,
  type RoadmapSignal,
  type RoadmapSignalSeverity,
} from '@roadmap/shared'
import RoadmapSignalHoverTooltip from './RoadmapSignalHoverTooltip'
import RoadmapSignalIcon from './RoadmapSignalIcon'

const TIER_STYLES: Record<RoadmapSignalSeverity, { fill: string }> = {
  critical: {
    fill: ROADMAP_SIGNAL_COLORS.critical,
  },
  warning: {
    fill: ROADMAP_SIGNAL_COLORS.warning,
  },
}

export type RoadmapSignalCardChromeVariant = 'feature' | 'milestone'
export type RoadmapSignalCardChromeSize = 'sm' | 'md'

const CHROME_METRICS = {
  sm: {
    barH: 3,
    tabSquare: 20,
    tabBottomLeftRadius: 6,
    iconClass: 'w-4 h-4',
    messageClass: 'text-[8px] leading-tight',
    messagePadX: 4,
    messagePadRightExtra: 2,
  },
  md: {
    barH: 4,
    tabSquare: 28,
    tabBottomLeftRadius: 8,
    iconClass: 'w-5 h-5',
    messageClass: 'text-[10px] leading-snug',
    messagePadX: 6,
    messagePadRightExtra: 4,
  },
} as const

export function getRoadmapSignalTabWidth(size: RoadmapSignalCardChromeSize = 'md'): number {
  return CHROME_METRICS[size].tabSquare
}

/** Card border: signal color on sides/bottom; top stripe comes from chrome bar. */
export function getRoadmapSignalCardBorderStyle(
  signals: RoadmapSignal[],
  fallbackBorderColor: string,
): CSSProperties {
  const primary = primaryRoadmapSignal(signals)
  const color = primary ? ROADMAP_SIGNAL_COLORS[primary.severity] : fallbackBorderColor

  if (primary) {
    return {
      boxShadow: `inset 2px 0 0 0 ${color}, inset -2px 0 0 0 ${color}, inset 0 -2px 0 0 ${color}`,
    }
  }

  return { boxShadow: `inset 0 0 0 2px ${color}` }
}

interface RoadmapSignalCardChromeProps {
  signals: RoadmapSignal[]
  /** feature: icon-only overlay. milestone: inline header with message. */
  variant?: RoadmapSignalCardChromeVariant
  size?: RoadmapSignalCardChromeSize
  className?: string
  backgroundColor?: string
  dataTestId?: string
}

export default function RoadmapSignalCardChrome({
  signals,
  variant = 'milestone',
  size = 'md',
  className,
  backgroundColor = '#ffffff',
  dataTestId,
}: RoadmapSignalCardChromeProps) {
  const primary = primaryRoadmapSignal(signals)
  if (!primary) return null

  const tier = TIER_STYLES[primary.severity]
  const fill = tier.fill
  const isFeature = variant === 'feature'
  const metrics = CHROME_METRICS[size]
  const tabSize = metrics.tabSquare

  const tabSquare = (
    <div
      className="flex cursor-help items-center justify-center"
      style={{
        width: tabSize,
        height: tabSize,
        backgroundColor: fill,
        borderBottomLeftRadius: metrics.tabBottomLeftRadius,
      }}
      data-testid={`roadmap-signal-${primary.id}`}
    >
      <RoadmapSignalIcon severity={primary.severity} className={metrics.iconClass} />
    </div>
  )

  return (
    <div
      className={clsx(
        'overflow-hidden',
        isFeature
          ? 'absolute top-0 left-0 right-0 z-10 pointer-events-none'
          : 'relative flex-shrink-0',
        className,
      )}
      data-testid={dataTestId ?? 'roadmap-signal-card-chrome'}
      data-signal-severity={primary.severity}
      style={{
        height: tabSize,
        backgroundColor: isFeature ? undefined : backgroundColor,
      }}
    >
      <div
        className="absolute top-0 left-0 right-0 z-[1] pointer-events-none"
        style={{
          height: metrics.barH,
          backgroundColor: fill,
        }}
      />

      <RoadmapSignalHoverTooltip
        signals={signals}
        align="right"
        className={clsx('absolute top-0 right-0 z-[2]', isFeature && 'pointer-events-auto')}
      >
        {tabSquare}
      </RoadmapSignalHoverTooltip>

      <div
        data-testid="roadmap-signal-card-header"
        className="absolute top-0 left-0 right-0 pointer-events-none z-[3]"
        style={{ height: metrics.barH }}
      />

      {!isFeature && (
        <div
          className="absolute z-[1]"
          style={{
            top: metrics.barH,
            left: 0,
            right: tabSize,
            bottom: 0,
          }}
        >
          <RoadmapSignalHoverTooltip signals={signals} align="right" className="h-full">
            <div
              className="flex h-full cursor-help items-center justify-end"
              style={{
                paddingLeft: metrics.messagePadX,
                paddingRight: metrics.messagePadRightExtra,
              }}
            >
              <p
                className={clsx(
                  'min-w-0 max-w-full truncate text-right font-medium text-gray-700',
                  metrics.messageClass,
                )}
              >
                {primary.message}
              </p>
            </div>
          </RoadmapSignalHoverTooltip>
        </div>
      )}
    </div>
  )
}
