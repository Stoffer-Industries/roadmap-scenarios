-- AlterTable (nullable = existing rows use NULL; same as “inherit feature cost” in app)
ALTER TABLE "FeaturePlacement" ADD COLUMN "costSprintsOverride" INTEGER NULL;

-- CreateTable
CREATE TABLE "ScenarioRelease" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "releaseId" TEXT NOT NULL,
    "startSprint" INTEGER NOT NULL,
    "endSprint" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScenarioRelease_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ScenarioRelease_scenarioId_releaseId_key" ON "ScenarioRelease"("scenarioId", "releaseId");

-- CreateIndex
CREATE INDEX "ScenarioRelease_scenarioId_idx" ON "ScenarioRelease"("scenarioId");

-- AddForeignKey
ALTER TABLE "ScenarioRelease" ADD CONSTRAINT "ScenarioRelease_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScenarioRelease" ADD CONSTRAINT "ScenarioRelease_releaseId_fkey" FOREIGN KEY ("releaseId") REFERENCES "Release"("id") ON DELETE CASCADE ON UPDATE CASCADE;
