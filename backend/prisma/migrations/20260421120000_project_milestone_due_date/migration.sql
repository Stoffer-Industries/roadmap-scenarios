-- CreateTable
CREATE TABLE "ProjectMilestoneDueDate" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "milestoneId" TEXT NOT NULL,
    "dueDate" DATE NOT NULL,
    "jiraUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectMilestoneDueDate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProjectMilestoneDueDate_projectId_milestoneId_key" ON "ProjectMilestoneDueDate"("projectId", "milestoneId");

-- CreateIndex
CREATE INDEX "ProjectMilestoneDueDate_milestoneId_idx" ON "ProjectMilestoneDueDate"("milestoneId");

-- AddForeignKey
ALTER TABLE "ProjectMilestoneDueDate" ADD CONSTRAINT "ProjectMilestoneDueDate_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectMilestoneDueDate" ADD CONSTRAINT "ProjectMilestoneDueDate_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "Milestone"("id") ON DELETE CASCADE ON UPDATE CASCADE;
