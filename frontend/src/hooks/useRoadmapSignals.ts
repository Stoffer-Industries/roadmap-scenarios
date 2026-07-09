import { useMemo } from 'react'
import {
  evaluateRoadmapSignals,
  indexFeatureSignals,
  indexMilestoneGroupSignals,
  indexQuarterSignals,
  type RoadmapSignal,
  type RoadmapSignalContext,
} from '@roadmap/shared'

export function useRoadmapSignals(ctx: RoadmapSignalContext | null): {
  signals: RoadmapSignal[]
  featureSignals: Map<string, RoadmapSignal[]>
  milestoneGroupSignals: Map<string, RoadmapSignal[]>
  quarterSignals: Map<number, RoadmapSignal[]>
} {
  return useMemo(() => {
    if (!ctx) {
      return {
        signals: [],
        featureSignals: new Map(),
        milestoneGroupSignals: new Map(),
        quarterSignals: new Map(),
      }
    }
    const signals = evaluateRoadmapSignals(ctx)
    return {
      signals,
      featureSignals: indexFeatureSignals(signals),
      milestoneGroupSignals: indexMilestoneGroupSignals(signals),
      quarterSignals: indexQuarterSignals(signals),
    }
  }, [ctx])
}
