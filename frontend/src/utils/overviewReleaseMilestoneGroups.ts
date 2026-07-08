import type { Feature, FeaturePlacement, Milestone, Project, Release } from '../types'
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
  if (groupFeatures.length === 0) return null
  let maxEnd = 0
  for (const f of groupFeatures) {
    const p = placementMap.get(f.id)
    if (!p) return null
    maxEnd = Math.max(maxEnd, p.startSprint + effectiveFeatureCostSprints(f, p))
  }
  return maxEnd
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
  scenarioFeatureMilestoneOverrideMap?: Map<string, { milestoneIdOverride: string }>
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

        const featureEndSprint =
          placement.startSprint + effectiveFeatureCostSprints(feature, placement)
        if (featureEndSprint > release.startSprint) continue

        const previousRelease = sortedReleases
          .filter(r => r.startSprint < release.startSprint)
          .sort((a, b) => b.startSprint - a.startSprint)[0]

        const previousReleaseStart = previousRelease?.startSprint ?? 0

        if (featureEndSprint > previousReleaseStart) {
          releaseFeatures.push(feature)
        }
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
        if (featureEndSprint > release.startSprint) {
          allCompleted = false
          break
        }
        latestEndSprint = Math.max(latestEndSprint, featureEndSprint)
      }

      if (allCompleted && latestEndSprint > 0) {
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
