import { api } from './client'
import type { OverviewRow } from '../types'

export interface CreateOverviewRowRequest {
  title: string
  milestoneIds?: string[]
  color?: string
}

export interface UpdateOverviewRowRequest {
  title?: string
  milestoneIds?: string[]
  displayOrder?: number
  color?: string
}

export const overviewRowsApi = {
  list: () => api.get<OverviewRow[]>('/overview-rows'),

  get: (id: string) => api.get<OverviewRow>(`/overview-rows/${id}`),

  create: (data: CreateOverviewRowRequest) => api.post<OverviewRow>('/overview-rows', data),

  update: (id: string, data: UpdateOverviewRowRequest) => api.patch<OverviewRow>(`/overview-rows/${id}`, data),

  delete: (id: string) => api.delete<void>(`/overview-rows/${id}`),

  reorder: (rowIds: string[]) => api.post<OverviewRow[]>('/overview-rows/reorder', { rowIds }),
}
