import {
  effectiveFeatureCostSprints,
  effectiveFeatureMilestoneId,
  effectiveAllowStabilizationDelivery,
  type FeatureCostLike,
  type FeatureMilestoneLike,
  type PlacementCostLike,
  type PlacementMilestoneLike,
  type PlacementStabilizationLike,
  type ScenarioFeatureMilestoneLike,
  type ScenarioFeatureStabilizationLike,
} from './placementEffective.js'
import { formatCalendarDateYmd, formatReleaseEndDate, SPRINTS_PER_QUARTER } from './sprintCalendar.js'
import {
  featureCompletionEndSprint,
  findDeliveryReleaseForFeatureCompletionSprint,
  isFeatureCompletingInStabilizationWindow,
  isReleaseTrainEndAfterDueDate,
  maxGroupCompletionEndSprint,
  type FeatureDeliveryLike,
  type ReleaseWindowLike,
} from './roadmapDelivery.js'

export type RoadmapSignalId =
  | 'late_vs_milestone_due'
  | 'maintenance_capacity_shortfall'
  | 'stabilization_delivery'

export type RoadmapSignalScope = 'feature' | 'milestone_group' | 'quarter'

export type RoadmapSignalSeverity = 'warning' | 'critical'

/** Border / chrome fill colors for roadmap signal tiers. */
export const ROADMAP_SIGNAL_COLORS: Record<RoadmapSignalSeverity, string> = {
  critical: '#ef4444',
  warning: '#facc15',
}

export interface RoadmapSignal {
  id: RoadmapSignalId
  scope: RoadmapSignalScope
  targetKey: string
  severity: RoadmapSignalSeverity
  message: string
  detail: string
  canFix?: boolean
}

export interface FeatureForRoadmapSignals extends FeatureCostLike, FeatureMilestoneLike {
  id: string
  title?: string
  projectId?: string | null
}

export interface PlacementForRoadmapSignals extends PlacementCostLike, PlacementMilestoneLike, PlacementStabilizationLike {
  featureId: string
  startSprint: number
}

export interface RoadmapSignalContext {
  features: FeatureForRoadmapSignals[]
  placements: PlacementForRoadmapSignals[]
  releases: ReleaseWindowLike[]
  dueDateByProjectMilestone: Record<string, string>
  scenarioFeatureMilestoneOverrides?: Record<string, ScenarioFeatureMilestoneLike>
  scenarioFeatureStabilizationOverrides?: Record<string, ScenarioFeatureStabilizationLike>
  hiddenProjectIds?: Set<string>
  maintenanceSprintsPerQuarter?: number
  squadCount?: number
  totalTimelineSprints?: number
  anchorYear?: number
}

function buildPlacementMap(
  placements: PlacementForRoadmapSignals[],
): Map<string, PlacementForRoadmapSignals> {
  return new Map(placements.map((p) => [p.featureId, p]))
}

function featureAllowsStabilizationDelivery(
  featureId: string,
  placementMap: Map<string, PlacementForRoadmapSignals>,
  stabilizationOverrideMap: Record<string, ScenarioFeatureStabilizationLike>,
): boolean {
  return effectiveAllowStabilizationDelivery(
    placementMap.get(featureId),
    stabilizationOverrideMap[featureId],
  )
}

/**
 * Calendar: flag a placed feature when its stabilization-aware projected delivery
 * release train end is after the project+milestone due date. Yellow stabilization
 * delivery signals take precedence (see evaluateStabilizationSignals).
 */
function evaluateFeatureFreezeMissSignals(ctx: RoadmapSignalContext): RoadmapSignal[] {
  const signals: RoadmapSignal[] = []
  const hidden = ctx.hiddenProjectIds ?? new Set<string>()
  const sortedReleases = [...ctx.releases].sort((a, b) => a.startSprint - b.startSprint)
  const placementMap = buildPlacementMap(ctx.placements)
  const overrideMap = ctx.scenarioFeatureMilestoneOverrides ?? {}
  const stabilizationMap = ctx.scenarioFeatureStabilizationOverrides ?? {}

  for (const feature of ctx.features) {
    if (!feature.projectId || hidden.has(feature.projectId)) continue

    const placement = placementMap.get(feature.id)
    if (!placement) continue

    const effMid = effectiveFeatureMilestoneId(feature, placement, overrideMap[feature.id])
    if (!effMid) continue

    const dueDate = ctx.dueDateByProjectMilestone[`${feature.projectId}:${effMid}`]
    if (!dueDate) continue

    const deliveryProps: FeatureDeliveryLike = {
      allowStabilizationDelivery: featureAllowsStabilizationDelivery(
        feature.id,
        placementMap,
        stabilizationMap,
      ),
    }
    const endSprint = featureCompletionEndSprint(feature, placement)
    const deliveryRelease = findDeliveryReleaseForFeatureCompletionSprint(
      deliveryProps,
      endSprint,
      sortedReleases,
    )
    if (!deliveryRelease) continue

    if (isFeatureCompletingInStabilizationWindow(deliveryProps, endSprint, deliveryRelease)) {
      continue
    }

    if (!isReleaseTrainEndAfterDueDate(deliveryRelease.endSprint, dueDate, ctx.anchorYear)) continue

    const dueDateLabel = formatCalendarDateYmd(dueDate)
    const releaseName = deliveryRelease.name?.trim() || 'this release'
    const endDateLabel = formatReleaseEndDate(deliveryRelease.endSprint, ctx.anchorYear)
    signals.push({
      id: 'late_vs_milestone_due',
      scope: 'feature',
      targetKey: feature.id,
      severity: 'critical',
      message: 'Behind schedule',
      detail: `${feature.title ?? 'Feature'} is projected to deliver on ${releaseName} (${endDateLabel}), after the milestone due date (${dueDateLabel}).`,
    })
  }

  return signals
}

/** Overview: milestone group projected delivery after configured project+milestone due date. */
function evaluateMilestoneGroupDueSignals(ctx: RoadmapSignalContext): RoadmapSignal[] {
  const signals: RoadmapSignal[] = []
  const hidden = ctx.hiddenProjectIds ?? new Set<string>()
  const sortedReleases = [...ctx.releases].sort((a, b) => a.startSprint - b.startSprint)
  const placementMap = buildPlacementMap(ctx.placements)
  const overrideMap = ctx.scenarioFeatureMilestoneOverrides ?? {}
  const stabilizationMap = ctx.scenarioFeatureStabilizationOverrides ?? {}

  const bucketFeatures = new Map<string, FeatureForRoadmapSignals[]>()
  for (const feature of ctx.features) {
    if (!feature.projectId || hidden.has(feature.projectId)) continue
    const placement = placementMap.get(feature.id)
    if (!placement) continue
    const effMid = effectiveFeatureMilestoneId(feature, placement, overrideMap[feature.id])
    if (!effMid) continue
    const key = `${feature.projectId}:${effMid}`
    const list = bucketFeatures.get(key) ?? []
    if (!list.some((f) => f.id === feature.id)) list.push(feature)
    bucketFeatures.set(key, list)
  }

  for (const [projectMilestoneKey, groupFeatures] of bucketFeatures) {
    const dueDate = ctx.dueDateByProjectMilestone[projectMilestoneKey]
    if (!dueDate) continue

    const latestEnd = maxGroupCompletionEndSprint(groupFeatures, placementMap)
    if (latestEnd === null) continue

    // Prefer later delivery release on end-sprint ties (non-stabilization over
    // stabilization) so milestone-group lateness uses the stricter train.
    const slowestFeature = groupFeatures.reduce<FeatureForRoadmapSignals | null>((slowest, feature) => {
      const placement = placementMap.get(feature.id)
      if (!placement) return slowest
      const end = featureCompletionEndSprint(feature, placement)
      if (!slowest) return feature
      const slowestPlacement = placementMap.get(slowest.id)!
      const slowestEnd = featureCompletionEndSprint(slowest, slowestPlacement)
      if (end > slowestEnd) return feature
      if (end < slowestEnd) return slowest

      const delivery: FeatureDeliveryLike = {
        allowStabilizationDelivery: featureAllowsStabilizationDelivery(
          feature.id,
          placementMap,
          stabilizationMap,
        ),
      }
      const slowestDeliveryProps: FeatureDeliveryLike = {
        allowStabilizationDelivery: featureAllowsStabilizationDelivery(
          slowest.id,
          placementMap,
          stabilizationMap,
        ),
      }
      const deliveryRelease = findDeliveryReleaseForFeatureCompletionSprint(
        delivery,
        end,
        sortedReleases,
      )
      const slowestDeliveryRelease = findDeliveryReleaseForFeatureCompletionSprint(
        slowestDeliveryProps,
        slowestEnd,
        sortedReleases,
      )
      if (!deliveryRelease) return slowest
      if (!slowestDeliveryRelease) return feature
      return deliveryRelease.startSprint > slowestDeliveryRelease.startSprint ? feature : slowest
    }, null)
    if (!slowestFeature) continue

    const slowestDelivery: FeatureDeliveryLike = {
      allowStabilizationDelivery: featureAllowsStabilizationDelivery(
        slowestFeature.id,
        placementMap,
        stabilizationMap,
      ),
    }
    const release = findDeliveryReleaseForFeatureCompletionSprint(
      slowestDelivery,
      latestEnd,
      sortedReleases,
    )
    if (!release) continue

    if (!isReleaseTrainEndAfterDueDate(release.endSprint, dueDate, ctx.anchorYear)) continue

    const first = groupFeatures[0]
    const firstPlacement = first ? placementMap.get(first.id) : undefined
    const effMid = first
      ? effectiveFeatureMilestoneId(first, firstPlacement, overrideMap[first.id])
      : null
    const groupKey = `${effMid ?? 'no-milestone'}:${first?.projectId ?? 'null'}`
    const endDateLabel = formatReleaseEndDate(release.endSprint, ctx.anchorYear)
    const dueDateLabel = formatCalendarDateYmd(dueDate)
    const releaseName = release.name?.trim() || 'this release'

    signals.push({
      id: 'late_vs_milestone_due',
      scope: 'milestone_group',
      targetKey: groupKey,
      severity: 'critical',
      message: 'Behind schedule',
      detail: `Projected delivery on ${releaseName} (${endDateLabel}) is after the milestone due date (${dueDateLabel}).`,
    })
  }

  return signals
}

function evaluateStabilizationSignals(ctx: RoadmapSignalContext): RoadmapSignal[] {
  const signals: RoadmapSignal[] = []
  const hidden = ctx.hiddenProjectIds ?? new Set<string>()
  const sortedReleases = [...ctx.releases].sort((a, b) => a.startSprint - b.startSprint)
  const placementMap = buildPlacementMap(ctx.placements)
  const stabilizationMap = ctx.scenarioFeatureStabilizationOverrides ?? {}

  for (const feature of ctx.features) {
    if (
      !featureAllowsStabilizationDelivery(feature.id, placementMap, stabilizationMap)
    ) {
      continue
    }
    if (feature.projectId && hidden.has(feature.projectId)) continue

    const placement = placementMap.get(feature.id)
    if (!placement) continue

    const deliveryProps: FeatureDeliveryLike = { allowStabilizationDelivery: true }
    const endSprint = featureCompletionEndSprint(feature, placement)
    const release = findDeliveryReleaseForFeatureCompletionSprint(deliveryProps, endSprint, sortedReleases)
    if (!release) continue

    if (!isFeatureCompletingInStabilizationWindow(deliveryProps, endSprint, release)) continue

    const releaseName = release.name?.trim() || 'this release'

    signals.push({
      id: 'stabilization_delivery',
      scope: 'feature',
      targetKey: feature.id,
      severity: 'warning',
      message: 'Delivery after feature freeze',
      detail: `${feature.title ?? 'Feature'} being completed during the stabilization of ${releaseName}.`,
    })
  }

  return signals
}

function evaluateMaintenanceSignals(ctx: RoadmapSignalContext): RoadmapSignal[] {
  const signals: RoadmapSignal[] = []
  const required = ctx.maintenanceSprintsPerQuarter ?? 0
  const squadCount = ctx.squadCount ?? 0
  if (required <= 0 || squadCount <= 0) return signals

  const totalSprints = ctx.totalTimelineSprints ?? SPRINTS_PER_QUARTER * 4
  const numQuarters = Math.ceil(totalSprints / SPRINTS_PER_QUARTER)
  const totalSquadSprintsPerQuarter = SPRINTS_PER_QUARTER * squadCount
  const featureById = new Map(ctx.features.map((f) => [f.id, f]))

  for (let q = 0; q < numQuarters; q++) {
    const quarterStartSprint = q * SPRINTS_PER_QUARTER
    const quarterEndSprint = quarterStartSprint + SPRINTS_PER_QUARTER
    let usedSprintSlots = 0

    for (const placement of ctx.placements) {
      const feature = featureById.get(placement.featureId)
      if (!feature) continue
      const featureStart = placement.startSprint
      const featureEnd = featureStart + effectiveFeatureCostSprints(feature, placement)
      const overlapStart = Math.max(featureStart, quarterStartSprint)
      const overlapEnd = Math.min(featureEnd, quarterEndSprint)
      if (overlapEnd > overlapStart) {
        usedSprintSlots += overlapEnd - overlapStart
      }
    }

    const availableMaintenance = totalSquadSprintsPerQuarter - usedSprintSlots
    if (availableMaintenance < required) {
      signals.push({
        id: 'maintenance_capacity_shortfall',
        scope: 'quarter',
        targetKey: String(q),
        severity: 'warning',
        message: `Only ${availableMaintenance}/${required} maintenance sprints`,
        detail: `This quarter needs ${required - availableMaintenance} more free sprint slots for maintenance.`,
        canFix: true,
      })
    }
  }

  return signals
}

export function evaluateRoadmapSignals(ctx: RoadmapSignalContext): RoadmapSignal[] {
  return [
    ...evaluateFeatureFreezeMissSignals(ctx),
    ...evaluateMilestoneGroupDueSignals(ctx),
    ...evaluateStabilizationSignals(ctx),
    ...evaluateMaintenanceSignals(ctx),
  ]
}

export function indexFeatureSignals(signals: RoadmapSignal[]): Map<string, RoadmapSignal[]> {
  const map = new Map<string, RoadmapSignal[]>()
  for (const signal of signals) {
    if (signal.scope !== 'feature') continue
    const list = map.get(signal.targetKey) ?? []
    list.push(signal)
    map.set(signal.targetKey, list)
  }
  return map
}

export function indexMilestoneGroupSignals(signals: RoadmapSignal[]): Map<string, RoadmapSignal[]> {
  const map = new Map<string, RoadmapSignal[]>()
  for (const signal of signals) {
    if (signal.scope !== 'milestone_group') continue
    const list = map.get(signal.targetKey) ?? []
    list.push(signal)
    map.set(signal.targetKey, list)
  }
  return map
}

export function indexQuarterSignals(signals: RoadmapSignal[]): Map<number, RoadmapSignal[]> {
  const map = new Map<number, RoadmapSignal[]>()
  for (const signal of signals) {
    if (signal.scope !== 'quarter') continue
    const q = Number.parseInt(signal.targetKey, 10)
    if (!Number.isFinite(q)) continue
    const list = map.get(q) ?? []
    list.push(signal)
    map.set(q, list)
  }
  return map
}

export function hasCriticalFeatureSignal(signals: RoadmapSignal[]): boolean {
  return signals.some((s) => s.severity === 'critical')
}

export function hasStabilizationFeatureSignal(signals: RoadmapSignal[]): boolean {
  return signals.some((s) => s.id === 'stabilization_delivery')
}

/** Highest-priority signal for card chrome (critical before warning). */
export function primaryRoadmapSignal(signals: RoadmapSignal[]): RoadmapSignal | null {
  if (signals.length === 0) return null
  const critical = signals.find((s) => s.severity === 'critical')
  if (critical) return critical
  return signals[0] ?? null
}
