-- Per-scenario stabilization delivery: placement column + unplaced branch overrides.

ALTER TABLE "FeaturePlacement" ADD COLUMN "allowStabilizationDelivery" BOOLEAN NOT NULL DEFAULT false;

UPDATE "FeaturePlacement" fp
SET "allowStabilizationDelivery" = true
FROM "Feature" f
WHERE fp."featureId" = f.id
  AND f."allowStabilizationDelivery" = true;

CREATE TABLE "ScenarioFeatureStabilizationOverride" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "featureId" TEXT NOT NULL,
    "allowStabilizationDelivery" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScenarioFeatureStabilizationOverride_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ScenarioFeatureStabilizationOverride_scenarioId_featureId_key" ON "ScenarioFeatureStabilizationOverride"("scenarioId", "featureId");
CREATE INDEX "ScenarioFeatureStabilizationOverride_scenarioId_idx" ON "ScenarioFeatureStabilizationOverride"("scenarioId");
CREATE INDEX "ScenarioFeatureStabilizationOverride_featureId_idx" ON "ScenarioFeatureStabilizationOverride"("featureId");

ALTER TABLE "ScenarioFeatureStabilizationOverride" ADD CONSTRAINT "ScenarioFeatureStabilizationOverride_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ScenarioFeatureStabilizationOverride" ADD CONSTRAINT "ScenarioFeatureStabilizationOverride_featureId_fkey" FOREIGN KEY ("featureId") REFERENCES "Feature"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Feature" DROP COLUMN "allowStabilizationDelivery";
