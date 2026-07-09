import { api } from './client'
import type {
  Scenario,
  CreateScenarioRequest,
  FeaturePlacement,
  UpdatePlacementsRequest,
  UpdateReleaseWindowsRequest,
  CalendarRelease,
  ScenarioDelta,
  ScenarioFeatureMilestoneOverride,
  ScenarioFeatureStabilizationOverride,
} from '../types'

export interface UpdateScenarioRequest {
  name?: string
  maintenanceSprintsPerQuarter?: number
  projectPriorities?: string[]
}

export interface AutoScheduleRequest {
  projectPriorities: string[]
  maintenanceSprintsPerQuarter: number
}

export interface AutoScheduleResponse {
  message: string
  placedCount: number
}

export const scenariosApi = {
  list: () => api.get<Scenario[]>('/scenarios'),

  get: (id: string) => api.get<Scenario>(`/scenarios/${id}`),

  create: (data: CreateScenarioRequest) => api.post<Scenario>('/scenarios', data),

  update: (id: string, data: UpdateScenarioRequest) => api.patch<Scenario>(`/scenarios/${id}`, data),

  delete: (id: string) => api.delete<void>(`/scenarios/${id}`),

  getPlacements: (scenarioId: string) =>
    api.get<FeaturePlacement[]>(`/scenarios/${scenarioId}/placements`),

  getFeatureMilestoneOverrides: (scenarioId: string) =>
    api.get<ScenarioFeatureMilestoneOverride[]>(`/scenarios/${scenarioId}/feature-milestone-overrides`),

  getFeatureStabilizationOverrides: (scenarioId: string) =>
    api.get<ScenarioFeatureStabilizationOverride[]>(`/scenarios/${scenarioId}/feature-stabilization-overrides`),

  updatePlacements: (scenarioId: string, data: UpdatePlacementsRequest) =>
    api.patch<FeaturePlacement[]>(`/scenarios/${scenarioId}/placements`, data),

  getCalendarReleases: (scenarioId: string) =>
    api.get<CalendarRelease[]>(`/scenarios/${scenarioId}/calendar-releases`),

  updateReleaseWindows: (scenarioId: string, data: UpdateReleaseWindowsRequest) =>
    api.patch<CalendarRelease[]>(`/scenarios/${scenarioId}/release-windows`, data),

  autoSchedule: (scenarioId: string, data: AutoScheduleRequest) =>
    api.post<AutoScheduleResponse>(`/scenarios/${scenarioId}/auto-schedule`, data),

  compare: (scenarioId: string, baseScenarioId: string) =>
    api.get<ScenarioDelta[]>(`/scenarios/${scenarioId}/compare/${baseScenarioId}`),

  promoteToDefault: (id: string, data: { comments?: string }) =>
    api.post<Scenario>(`/scenarios/${id}/promote-to-default`, data),
}
