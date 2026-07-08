-- CreateTable
CREATE TABLE "ScenarioPromotion" (
    "id" TEXT NOT NULL,
    "newDefaultScenarioId" TEXT NOT NULL,
    "priorDefaultScenarioId" TEXT NOT NULL,
    "comments" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScenarioPromotion_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "ScenarioPromotion" ADD CONSTRAINT "ScenarioPromotion_newDefaultScenarioId_fkey" FOREIGN KEY ("newDefaultScenarioId") REFERENCES "Scenario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScenarioPromotion" ADD CONSTRAINT "ScenarioPromotion_priorDefaultScenarioId_fkey" FOREIGN KEY ("priorDefaultScenarioId") REFERENCES "Scenario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
