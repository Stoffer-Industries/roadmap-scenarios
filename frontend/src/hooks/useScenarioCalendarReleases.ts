import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { releasesApi, scenariosApi } from '../api'
import type { CalendarRelease } from '../types'

/**
 * Merged release train for a scenario (global catalog + per-scenario window overrides).
 * When scenarioId is set, never falls back to global releases while calendar-releases is loading —
 * that would show wrong end dates (e.g. Edelweiss on Aggressive before overrides load).
 */
export function useScenarioCalendarReleases(scenarioId: string | null) {
  const { data: globalReleases = [] } = useQuery({
    queryKey: ['releases'],
    queryFn: releasesApi.list,
  })

  const {
    data: calendarReleases,
    isSuccess: calendarReleasesReady,
    isFetching,
  } = useQuery({
    queryKey: ['calendar-releases', scenarioId],
    queryFn: () => scenariosApi.getCalendarReleases(scenarioId!),
    enabled: !!scenarioId,
  })

  const scenarioReleases = useMemo((): CalendarRelease[] => {
    if (!scenarioId) return globalReleases
    if (calendarReleasesReady) return calendarReleases ?? []
    return []
  }, [scenarioId, calendarReleasesReady, calendarReleases, globalReleases])

  return {
    scenarioReleases,
    isLoadingScenarioReleases: !!scenarioId && !calendarReleasesReady,
    isFetchingScenarioReleases: !!scenarioId && isFetching,
  }
}
