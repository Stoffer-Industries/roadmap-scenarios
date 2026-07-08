import { useQuery } from '@tanstack/react-query'
import { scenariosApi } from '../api'
import { useAppStore } from '../store'

/**
 * True when the header-selected scenario is the default (baseline).
 * Prefers the scenarios list (kept consistent on promote-to-default) over the
 * per-scenario detail query so `isDefault` is not stale after approving a branch.
 */
export function useSelectedScenarioIsDefault(): boolean {
  const { currentScenarioId } = useAppStore()

  const { data: scenarios = [] } = useQuery({
    queryKey: ['scenarios'],
    queryFn: scenariosApi.list,
  })

  const { data: scenarioDetail } = useQuery({
    queryKey: ['scenario', currentScenarioId],
    queryFn: () => (currentScenarioId ? scenariosApi.get(currentScenarioId) : Promise.resolve(null)),
    enabled: !!currentScenarioId,
  })

  if (!currentScenarioId) return false

  const fromList = scenarios.find(s => s.id === currentScenarioId)
  if (fromList) return fromList.isDefault

  return !!scenarioDetail?.isDefault
}
