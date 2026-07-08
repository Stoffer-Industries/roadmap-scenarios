import { api } from './client'
import type { Release } from '../types'

export interface CreateReleaseRequest {
  name: string
  startSprint: number
  endSprint: number
  color?: string
}

export interface UpdateReleaseRequest {
  name?: string
  startSprint?: number
  endSprint?: number
  color?: string
}

export const releasesApi = {
  list: () => api.get<Release[]>('/releases'),

  get: (id: string) => api.get<Release>(`/releases/${id}`),

  create: (data: CreateReleaseRequest) => api.post<Release>('/releases', data),

  update: (id: string, data: UpdateReleaseRequest) => api.patch<Release>(`/releases/${id}`, data),

  delete: (id: string) => api.delete<void>(`/releases/${id}`),
}
