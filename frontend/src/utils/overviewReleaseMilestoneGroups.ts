import type { Feature, FeaturePlacement, Milestone, Project, Release } from '../types'
import {
  effectiveAllowStabilizationDelivery,
  featureCompletionCutoffSprint,
  findDeliveryReleaseForFeatureCompletionSprint,
  maxGroupCompletionEndSprint as sharedMaxGroupCompletionEndSprint,
  type FeatureDeliveryLike,
} from '@roadmap/shared'
import { PLACEMENT_NO_MILESTONE_SENTINEL } from '../constants/placementMilestone'
import { effectiveFeatureCostSprints, effectiveFeatureMilestoneId } from './placementCost'

export interface OverviewMilestoneGroup {
  milestone: Milestone | null
  project: Project | null
  features: Feature[]
  completionSprint: number
}

export function overviewMilestoneGroupKey(milestone: Milestone | null, project: Project | null): string {
  const mid = milestone?.id ?? PLACEMENT_NO_MILESTONE_SENTINEL
  const pid = project?.id ?? 'null'
  return `${mid}:${pid}`
}

/** Latest completion sprint among features (same end formula as feature quarter badges). Null if any feature lacks a placement. */
export function maxGroupCompletionEndSprint(
  groupFeatures: Feature[],
  placementMap: Map<string, FeaturePlacement>
): number | null {
  return sharedMaxGroupCompletionEndSprint(groupFeatures, placementMap)
}

function featureEndSprint(feature: Feature, placement: FeaturePlacement): number {
  return placement.startSprint + effectiveFeatureCostSprints(feature, placement)
}

function featureDeliveryProps(
  placement: FeaturePlacement,
  scenarioStabilizationOverride?: { allowStabilizationDelivery: boolean },
): FeatureDeliveryLike {
  return {
    allowStabilizationDelivery: effectiveAllowStabilizationDelivery(
      placement,
      scenarioStabilizationOverride,
    ),
  }
}

function isSameRelease(a: Release, b: Release): boolean {
  if (a.id != null && b.id != null) return a.id === b.id
  return a.startSprint === b.startSprint && a.endSprint === b.endSprint
}

/**
 * Same rules as Quarterly Overview cells: groups features by milestone+project for a release,
 * using the given placement map and that scenario's release list (for previous-release windows).
 */
export function computeMilestoneGroupsForRelease(
  release: Release,
  milestoneIds: string[],
  features: Feature[],
  placementMap: Map<string, FeaturePlacement>,
  scenarioReleases: Release[],
  milestoneMap: Map<string, Milestone>,
  projectMap: Map<string, Project>,
  hiddenProjectIds: Set<string>,
  scenarioFeatureMilestoneOverrideMap?: Map<string, { milestoneIdOverride: string }>,
  scenarioFeatureStabilizationOverrideMap?: Map<string, { allowStabilizationDelivery: boolean }>,
): OverviewMilestoneGroup[] {
  const milestoneIdSet = new Set(milestoneIds)
  const includeNoMilestone = milestoneIdSet.has(PLACEMENT_NO_MILESTONE_SENTINEL)
  const completedGroups: OverviewMilestoneGroup[] = []
  const sortedReleases = [...scenarioReleases].sort((a, b) => a.startSprint - b.startSprint)

  const featuresByMilestoneAndProject = new Map<string, Feature[]>()
  features.forEach(feature => {
    const placement = placementMap.get(feature.id)
    const scenarioOverride = scenarioFeatureMilestoneOverrideMap?.get(feature.id)
    const effectiveMilestoneId = effectiveFeatureMilestoneId(feature, placement, scenarioOverride)

    if (effectiveMilestoneId && milestoneIdSet.has(effectiveMilestoneId)) {
      const key = `${effectiveMilestoneId}:${feature.projectId || 'null'}`
      if (!featuresByMilestoneAndProject.has(key)) {
        featuresByMilestoneAndProject.set(key, [])
      }
      featuresByMilestoneAndProject.get(key)!.push(feature)
    } else if (!effectiveMilestoneId && includeNoMilestone) {
      const key = `${PLACEMENT_NO_MILESTONE_SENTINEL}:${feature.projectId || 'null'}`
      if (!featuresByMilestoneAndProject.has(key)) {
        featuresByMilestoneAndProject.set(key, [])
      }
      featuresByMilestoneAndProject.get(key)!.push(feature)
    }
  })

  featuresByMilestoneAndProject.forEach((groupFeatures, key) => {
    const [milestoneId, projectId] = key.split(':')
    const isNoMilestone = milestoneId === PLACEMENT_NO_MILESTONE_SENTINEL
    const milestone = isNoMilestone ? null : milestoneMap.get(milestoneId)
    const project = projectId !== 'null' ? projectMap.get(projectId) : null

    if (projectId !== 'null' && hiddenProjectIds.has(projectId)) return
    if (!isNoMilestone && !milestone) return
    if (groupFeatures.length === 0) return

    if (isNoMilestone) {
      const releaseFeatures: Feature[] = []

      for (const feature of groupFeatures) {
        const placement = placementMap.get(feature.id)
        if (!placement) continue

        const endSprint = featureEndSprint(feature, placement)
        const stabilizationOverride = scenarioFeatureStabilizationOverrideMap?.get(feature.id)
        const deliveryRelease = findDeliveryReleaseForFeatureCompletionSprint(
          featureDeliveryProps(placement, stabilizationOverride),
          endSprint,
          sortedReleases,
        )
        if (!deliveryRelease || !isSameRelease(deliveryRelease as Release, release)) continue

        releaseFeatures.push(feature)
      }

      if (releaseFeatures.length > 0) {
        const latestEnd = Math.max(
          ...releaseFeatures.map(f => {
            const p = placementMap.get(f.id)!
            return p.startSprint + effectiveFeatureCostSprints(f, p)
          })
        )

        completedGroups.push({
          milestone: null,
          project: project || null,
          features: releaseFeatures,
          completionSprint: latestEnd,
        })
      }
    } else {
      let allCompleted = true
      let latestEndSprint = 0

      for (const feature of groupFeatures) {
        const placement = placementMap.get(feature.id)
        if (!placement) {
          allCompleted = false
          break
        }
        const featureEndSprint =
          placement.startSprint + effectiveFeatureCostSprints(feature, placement)
        const stabilizationOverride = scenarioFeatureStabilizationOverrideMap?.get(feature.id)
        if (
          featureEndSprint >
          featureCompletionCutoffSprint(
            featureDeliveryProps(placement, stabilizationOverride),
            release,
          )
        ) {
          allCompleted = false
          break
        }
        latestEndSprint = Math.max(latestEndSprint, featureEndSprint)
      }

      if (allCompleted && latestEndSprint > 0) {
        // Prefer later delivery release on end-sprint ties so a stabilization-enabled
        // twin does not map the group to an earlier train and drop it from Overview.
        const slowestFeature = groupFeatures.reduce((slowest, feature) => {
          const placement = placementMap.get(feature.id)
          if (!placement) return slowest
          const end = featureEndSprint(feature, placement)
          if (!slowest) return feature
          const slowestPlacement = placementMap.get(slowest.id)!
          const slowestEnd = featureEndSprint(slowest, slowestPlacement)
          if (end > slowestEnd) return feature
          if (end < slowestEnd) return slowest

          const stabilizationOverride = scenarioFeatureStabilizationOverrideMap?.get(feature.id)
          const slowestStabilizationOverride =
            scenarioFeatureStabilizationOverrideMap?.get(slowest.id)
          const delivery = findDeliveryReleaseForFeatureCompletionSprint(
            featureDeliveryProps(placement, stabilizationOverride),
            end,
            sortedReleases,
          )
          const slowestDelivery = findDeliveryReleaseForFeatureCompletionSprint(
            featureDeliveryProps(slowestPlacement, slowestStabilizationOverride),
            slowestEnd,
            sortedReleases,
          )
          if (!delivery) return slowest
          if (!slowestDelivery) return feature
          return delivery.startSprint > slowestDelivery.startSprint ? feature : slowest
        }, null as Feature | null)

        if (!slowestFeature) return

        const slowestPlacement = placementMap.get(slowestFeature.id)!
        const slowestStabilizationOverride =
          scenarioFeatureStabilizationOverrideMap?.get(slowestFeature.id)
        const deliveryRelease = findDeliveryReleaseForFeatureCompletionSprint(
          featureDeliveryProps(slowestPlacement, slowestStabilizationOverride),
          latestEndSprint,
          sortedReleases,
        )
        if (!deliveryRelease || !isSameRelease(deliveryRelease as Release, release)) return

        const previousRelease = sortedReleases
          .filter(r => r.startSprint < release.startSprint)
          .sort((a, b) => b.startSprint - a.startSprint)[0]

        const previousReleaseStart = previousRelease?.startSprint ?? 0

        if (latestEndSprint > previousReleaseStart) {
          completedGroups.push({
            milestone: milestone!,
            project: project || null,
            features: groupFeatures,
            completionSprint: latestEndSprint,
          })
        }
      }
    }
  })

  completedGroups.sort((a, b) => {
    const projectCompare = (a.project?.name || 'zzz').localeCompare(b.project?.name || 'zzz')
    if (projectCompare !== 0) return projectCompare
    const aName = a.milestone?.name || 'zzz No Milestone'
    const bName = b.milestone?.name || 'zzz No Milestone'
    return aName.localeCompare(bName)
  })

  return completedGroups
}
