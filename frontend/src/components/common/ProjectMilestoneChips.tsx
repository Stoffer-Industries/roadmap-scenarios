import clsx from 'clsx'

/**
 * Short label when the chip row overflows: initials from each word (e.g. "User Management" → "UM").
 * Words are split on spaces and common separators; each segment contributes its first Latin letter.
 * Single-word names use the first letter only (e.g. "Launch" → "L").
 */
export function compactMilestoneProjectLabel(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return '?'

  const segments = trimmed.split(/[\s\-_/|+,;:]+/).filter(Boolean)
  const lettersOnly = trimmed.replace(/[^A-Za-z]/g, '').toUpperCase()

  const initials = segments
    .map(seg => {
      const m = seg.match(/[A-Za-z]/)
      return m ? m[0]!.toUpperCase() : ''
    })
    .join('')

  if (initials.length >= 2) return initials.slice(0, 6)
  if (initials.length === 1) return initials

  if (lettersOnly.length >= 2) return lettersOnly.slice(0, 1)
  if (lettersOnly.length === 1) return lettersOnly
  return '?'
}

const CHIP_TEXT = 'text-[10px] font-semibold px-2 py-0.5 whitespace-nowrap'

function CardChipText({
  name,
  abbreviate,
  textClassName,
  visibleExtraClassName,
}: {
  name: string
  abbreviate: boolean
  textClassName: string
  visibleExtraClassName?: string
}) {
  const text = abbreviate ? compactMilestoneProjectLabel(name) : name
  return (
    <span
      data-chip-label-text
      className={clsx('block min-w-0 truncate', CHIP_TEXT, textClassName, visibleExtraClassName)}
    >
      {text}
    </span>
  )
}

/** Filled chip using project color — matches overview filters and release cards. */
export function ProjectChip({
  name,
  color,
  className,
  adaptiveCompact,
  abbreviate = false,
}: {
  name: string
  color: string
  className?: string
  /**
   * Feature-card layout: size to label, do not shrink in flex; parent row toggles {@link abbreviate}
   * when project + milestone chips together overflow the card.
   */
  adaptiveCompact?: boolean
  /** With {@link adaptiveCompact}, show {@link compactMilestoneProjectLabel} instead of the full name. */
  abbreviate?: boolean
}) {
  if (!adaptiveCompact) {
    return (
      <span
        className={clsx(
          'inline-block text-[10px] font-semibold text-white px-2 py-0.5 rounded whitespace-nowrap',
          className
        )}
        style={{ backgroundColor: color }}
        title={name}
      >
        {name}
      </span>
    )
  }

  return (
    <span
      className={clsx(
        'inline-block shrink-0 max-w-full rounded overflow-hidden align-bottom',
        className
      )}
      style={{ backgroundColor: color }}
      title={name}
    >
      <CardChipText
        name={name}
        abbreviate={Boolean(abbreviate)}
        textClassName="text-white font-semibold"
        visibleExtraClassName="rounded"
      />
    </span>
  )
}

/** Outlined chip: white background, neutral grey border and text. */
export function MilestoneChip({
  name,
  italic,
  className,
  adaptiveCompact,
  abbreviate = false,
}: {
  name: string
  italic?: boolean
  className?: string
  adaptiveCompact?: boolean
  abbreviate?: boolean
}) {
  if (!adaptiveCompact) {
    return (
      <span
        className={clsx(
          'inline-block text-[10px] font-semibold text-gray-700 bg-white border border-gray-300 px-2 py-0.5 rounded whitespace-nowrap',
          italic && 'italic',
          className
        )}
        title={name}
      >
        {name}
      </span>
    )
  }

  return (
    <span
      className={clsx(
        'inline-block shrink-0 max-w-full rounded bg-white overflow-hidden align-bottom',
        italic && 'italic',
        className
      )}
      title={name}
    >
      <CardChipText
        name={name}
        abbreviate={Boolean(abbreviate)}
        textClassName={clsx('font-semibold text-gray-700', italic && 'italic')}
        visibleExtraClassName="bg-white border border-gray-300 rounded"
      />
    </span>
  )
}
