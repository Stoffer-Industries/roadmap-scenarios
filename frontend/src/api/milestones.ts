import { api } from './client'
import type { Milestone, ProjectMilestoneDueDate } from '../types'

export const milestonesApi = {
  list: () => api.get<Milestone[]>('/milestones'),

  get: (id: string) => api.get<Milestone>(`/milestones/${id}`),

  create: (data: { name: string }) => api.post<Milestone>('/milestones', data),

  update: (id: string, data: { name?: string }) => api.patch<Milestone>(`/milestones/${id}`, data),

  delete: (id: string) => api.delete<void>(`/milestones/${id}`),

  listDueDates: () => api.get<ProjectMilestoneDueDate[]>('/milestones/due-dates'),

  listDueDatesForCalendar: () =>
    api.get<ProjectMilestoneDueDate[]>('/milestones/due-dates/calendar'),

  createDueDate: (data: { projectId: string; milestoneId: string; dueDate: string }) =>
    api.post<ProjectMilestoneDueDate>('/milestones/due-dates', data),

  updateDueDate: (
    id: string,
    data: { dueDate?: string; jiraUrl?: string | null },
  ) => api.patch<ProjectMilestoneDueDate>(`/milestones/due-dates/${id}`, data),

  deleteDueDate: (id: string) => api.delete<void>(`/milestones/due-dates/${id}`),
}
