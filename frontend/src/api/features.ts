import { api } from './client'
import type { Feature, CreateFeatureRequest, UpdateFeatureRequest } from '../types'

export const featuresApi = {
  list: (params?: { projectId?: string; milestoneId?: string }) => {
    const searchParams = new URLSearchParams()
    if (params?.projectId) searchParams.set('projectId', params.projectId)
    if (params?.milestoneId) searchParams.set('milestoneId', params.milestoneId)
    const query = searchParams.toString()
    return api.get<Feature[]>(`/features${query ? `?${query}` : ''}`)
  },

  get: (id: string) => api.get<Feature>(`/features/${id}`),

  create: (data: CreateFeatureRequest) => api.post<Feature>('/features', data),

  update: (id: string, data: UpdateFeatureRequest) =>
    api.patch<Feature>(`/features/${id}`, data),

  delete: (id: string) => api.delete<void>(`/features/${id}`),
}
