-- CreateTable
CREATE TABLE "ScenarioFeatureMilestoneOverride" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "featureId" TEXT NOT NULL,
    "milestoneIdOverride" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScenarioFeatureMilestoneOverride_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ScenarioFeatureMilestoneOverride_scenarioId_featureId_key" ON "ScenarioFeatureMilestoneOverride"("scenarioId", "featureId");

-- CreateIndex
CREATE INDEX "ScenarioFeatureMilestoneOverride_scenarioId_idx" ON "ScenarioFeatureMilestoneOverride"("scenarioId");

-- CreateIndex
CREATE INDEX "ScenarioFeatureMilestoneOverride_featureId_idx" ON "ScenarioFeatureMilestoneOverride"("featureId");

-- AddForeignKey
ALTER TABLE "ScenarioFeatureMilestoneOverride" ADD CONSTRAINT "ScenarioFeatureMilestoneOverride_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScenarioFeatureMilestoneOverride" ADD CONSTRAINT "ScenarioFeatureMilestoneOverride_featureId_fkey" FOREIGN KEY ("featureId") REFERENCES "Feature"("id") ON DELETE CASCADE ON UPDATE CASCADE;
