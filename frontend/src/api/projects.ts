import { api } from './client'
import type { Project } from '../types'

export const projectsApi = {
  list: () => api.get<Project[]>('/projects'),

  get: (id: string) => api.get<Project>(`/projects/${id}`),

  create: (data: { name: string; color: string }) =>
    api.post<Project>('/projects', data),

  update: (id: string, data: { name?: string; color?: string }) =>
    api.patch<Project>(`/projects/${id}`, data),

  delete: (id: string) => api.delete<void>(`/projects/${id}`),
}
