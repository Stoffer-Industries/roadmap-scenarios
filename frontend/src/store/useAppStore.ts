import { create } from 'zustand'

interface AppState {
  currentScenarioId: string | null
  zoomLevel: 'month' | 'quarter'
  setCurrentScenarioId: (id: string | null) => void
  setZoomLevel: (level: 'month' | 'quarter') => void
}

export const useAppStore = create<AppState>((set) => ({
  currentScenarioId: null,
  zoomLevel: 'month',
  setCurrentScenarioId: (id) => set({ currentScenarioId: id ?? null }),
  setZoomLevel: (level) => set({ zoomLevel: level }),
}))
