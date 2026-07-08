import { NOW_MARKER_COLOR } from '../../utils/timelineMarkerLayout'

interface NowLineMarkerProps {
  centerX: number
  /** When true, exposes `data-testid="calendar-now-cursor"` (first lane only). */
  withCursorTestId?: boolean
}

export default function NowLineMarker({ centerX, withCursorTestId = false }: NowLineMarkerProps) {
  return (
    <div
      className="absolute top-0 bottom-0 w-0.5 -translate-x-1/2 pointer-events-none z-[5]"
      style={{
        left: centerX,
        backgroundColor: NOW_MARKER_COLOR,
        opacity: 0.9,
      }}
      data-testid={withCursorTestId ? 'calendar-now-cursor' : undefined}
      title="Current sprint"
    />
  )
}
