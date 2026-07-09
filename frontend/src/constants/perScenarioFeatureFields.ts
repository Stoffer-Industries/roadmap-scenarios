/**
 * Feature PATCH fields that represent per-scenario roadmap state for placed features
 * (e.g. placement overrides). While the default (baseline) scenario is selected, these
 * must not be edited for features that have a placement on that baseline — switch to a
 * branch scenario to adjust roadmap-specific values.
 */
export const PER_SCENARIO_FEATURE_FIELDS_LOCKED_ON_BASELINE_WHEN_PLACED = [
  'costSprints',
  'milestone',
  'allowStabilizationDelivery',
] as const

export type PerScenarioFeatureFieldLockedOnBaselineWhenPlaced =
  (typeof PER_SCENARIO_FEATURE_FIELDS_LOCKED_ON_BASELINE_WHEN_PLACED)[number]

export function isPerScenarioFieldLockedOnBaseline(
  field: PerScenarioFeatureFieldLockedOnBaselineWhenPlaced,
  opts: { isDefaultScenario: boolean; featurePlacedInCurrentScenario: boolean },
): boolean {
  if (!opts.isDefaultScenario || !opts.featurePlacedInCurrentScenario) return false
  return (PER_SCENARIO_FEATURE_FIELDS_LOCKED_ON_BASELINE_WHEN_PLACED as readonly string[]).includes(
    field,
  )
}
