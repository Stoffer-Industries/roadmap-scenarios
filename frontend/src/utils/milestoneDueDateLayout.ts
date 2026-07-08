export const MILESTONE_LABEL_ROW_HEIGHT = 18
export const MILESTONE_LABEL_ROW_PADDING_Y = 4
export const MILESTONE_LABEL_GAP = 6
const CHAR_WIDTH_PX = 6.5
const LABEL_PADDING_X = 12
const LABEL_MAX_WIDTH = 200
const LABEL_MIN_WIDTH = 40

export function milestoneDueDateLabel(projectName: string, milestoneName: string): string {
  return `${projectName} ${milestoneName}`
}

export function estimateMilestoneLabelWidth(projectName: string, milestoneName: string): number {
  const text = milestoneDueDateLabel(projectName, milestoneName)
  return Math.min(LABEL_MAX_WIDTH, Math.max(LABEL_MIN_WIDTH, text.length * CHAR_WIDTH_PX + LABEL_PADDING_X))
}

export type MilestoneDueDateLineInput = {
  id: string
  sprint: number
  milestone: { name: string }
  project: { name: string; color: string }
  dueDate: string
}

export type MilestoneDueDateLayoutItem = MilestoneDueDateLineInput & {
  row: number
  /** Horizontal center within the sprint timeline (excludes the 150px label column). */
  centerX: number
}

export function layoutMilestoneDueDateLabels(
  lines: MilestoneDueDateLineInput[],
  sprintWidth: number,
): { items: MilestoneDueDateLayoutItem[]; rowCount: number } {
  if (lines.length === 0) {
    return { items: [], rowCount: 0 }
  }

  const sorted = [...lines].sort(
    (a, b) =>
      a.sprint - b.sprint ||
      a.milestone.name.localeCompare(b.milestone.name) ||
      a.project.name.localeCompare(b.project.name),
  )

  const rowEnds: number[] = []
  const items: MilestoneDueDateLayoutItem[] = []

  for (const line of sorted) {
    const centerX = line.sprint * sprintWidth + sprintWidth / 2
    const halfW = estimateMilestoneLabelWidth(line.project.name, line.milestone.name) / 2
    const left = centerX - halfW
    const right = centerX + halfW

    let row = 0
    while (row < rowEnds.length && left < rowEnds[row] + MILESTONE_LABEL_GAP) {
      row++
    }
    if (row === rowEnds.length) {
      rowEnds.push(right)
    } else {
      rowEnds[row] = Math.max(rowEnds[row], right)
    }

    items.push({ ...line, row, centerX })
  }

  const rowCount = Math.max(...items.map((item) => item.row)) + 1
  return { items, rowCount }
}

export function milestoneDueDatesRowHeightPx(rowCount: number): number {
  if (rowCount === 0) return 0
  return rowCount * MILESTONE_LABEL_ROW_HEIGHT + MILESTONE_LABEL_ROW_PADDING_Y * 2
}
