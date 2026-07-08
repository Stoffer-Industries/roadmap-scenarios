import type { MilestoneDueDateLayoutItem } from '../../utils/milestoneDueDateLayout'

interface MilestoneDueDateLineMarkersProps {
  items: MilestoneDueDateLayoutItem[]
}

/** Vertical markers between sprint grid and lane content (releases / features). */
export default function MilestoneDueDateLineMarkers({ items }: MilestoneDueDateLineMarkersProps) {
  if (items.length === 0) return null

  return (
    <>
      {items.map((item) => (
        <div
          key={item.id}
          data-testid="milestone-due-date-line"
          className="absolute top-0 bottom-0 w-0.5 -translate-x-1/2 pointer-events-none z-[5]"
          style={{
            left: item.centerX,
            backgroundColor: item.project.color,
            opacity: 0.9,
          }}
          title={`${item.project.name} ${item.milestone.name} (${item.dueDate})`}
        />
      ))}
    </>
  )
}
