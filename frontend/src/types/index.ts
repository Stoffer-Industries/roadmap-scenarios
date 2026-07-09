export interface Project {
  id: string
  name: string
  color: string
  createdAt: string
  updatedAt: string
}

export interface Milestone {
  id: string
  name: string
  color: string
  createdAt: string
  updatedAt: string
}

/** One due date per project + milestone pair (global, not per scenario). */
export interface ProjectMilestoneDueDate {
  id: string
  projectId: string
  milestoneId: string
  dueDate: string
  jiraUrl: string | null
  project: Pick<Project, 'id' | 'name' | 'color'>
  milestone: Pick<Milestone, 'id' | 'name'>
}

export interface Squad {
  id: string
  name: string
  displayOrder: number
  createdAt: string
  updatedAt: string
}

export interface Feature {
  id: string
  title: string
  description: string | null
  projectId: string | null
  milestoneId: string | null
  costSprints: number
  createdAt: string
  updatedAt: string
  project?: Project | null
  milestone?: Milestone | null
}

export interface ScenarioFeatureMilestoneOverride {
  id: string
  scenarioId: string
  featureId: string
  milestoneIdOverride: string
  createdAt: string
  updatedAt: string
}

export interface ScenarioFeatureStabilizationOverride {
  id: string
  scenarioId: string
  featureId: string
  allowStabilizationDelivery: boolean
  createdAt: string
  updatedAt: string
}

export interface Scenario {
  id: string
  name: string
  parentScenarioId: string | null
  isDefault: boolean
  maintenanceSprintsPerQuarter: number
  projectPriorities: string // JSON string array of project IDs
  createdAt: string
  updatedAt: string
}

export interface Release {
  id: string
  name: string
  startSprint: number
  endSprint: number
  color: string
  createdAt: string
  updatedAt: string
}

/** Release row merged with optional per-scenario window (Calendar / roadmap). */
export interface CalendarRelease extends Release {
  hasScenarioOverride?: boolean
}

export interface OverviewRow {
  id: string
  title: string
  milestoneIds: string // JSON string array of milestone IDs
  displayOrder: number
  color: string
  createdAt: string
  updatedAt: string
}

export interface FeaturePlacement {
  id: string
  scenarioId: string
  featureId: string
  squadId: string
  startSprint: number
  displayOrder: number
  /** When set, overrides Feature.costSprints for this scenario only. */
  costSprintsOverride?: number | null
  /** When set, overrides Feature.milestoneId for this scenario; `__no_milestone__` = explicit none. */
  milestoneIdOverride?: string | null
  /** Per-scenario: may complete during release stabilization and still ship on that release. */
  allowStabilizationDelivery?: boolean
  createdAt: string
  updatedAt: string
  feature?: Feature
  squad?: Squad
}

export interface ScenarioDelta {
  featureId: string
  feature: Feature
  baseStartSprint: number | null
  compareStartSprint: number | null
  baseSquadId: string | null
  compareSquadId: string | null
  sprintDifference: number
  squadChanged: boolean
  status: 'earlier' | 'later' | 'same' | 'added' | 'removed' | 'reassigned'
}

// API request/response types
export interface CreateFeatureRequest {
  title: string
  description?: string
  projectId?: string
  milestoneId?: string
  costSprints: number
  allowStabilizationDelivery?: boolean
  scenarioId?: string
}

export interface UpdateFeatureRequest {
  title?: string
  description?: string | null
  projectId?: string | null
  milestoneId?: string | null
  costSprints?: number
  allowStabilizationDelivery?: boolean
  /** When provided for non-default scenarios, placed-feature cost edits apply to scenario override. */
  scenarioId?: string
}

export interface CreateScenarioRequest {
  name: string
  parentScenarioId?: string
}

export interface UpdatePlacementsRequest {
  placements: {
    featureId: string
    squadId: string
    startSprint: number
    displayOrder: number
    costSprintsOverride?: number | null
    milestoneIdOverride?: string | null
    allowStabilizationDelivery?: boolean
  }[]
}

export interface UpdateReleaseWindowsRequest {
  windows: { releaseId: string; startSprint: number; endSprint: number }[]
}
