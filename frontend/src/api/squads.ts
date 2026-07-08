import { api } from './client'
import type { Squad } from '../types'

export const squadsApi = {
  list: () => api.get<Squad[]>('/squads'),

  get: (id: string) => api.get<Squad>(`/squads/${id}`),

  create: (data: { name: string; displayOrder: number }) =>
    api.post<Squad>('/squads', data),

  update: (id: string, data: { name?: string; displayOrder?: number }) =>
    api.patch<Squad>(`/squads/${id}`, data),

  delete: (id: string) => api.delete<void>(`/squads/${id}`),
}
