-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "sentToClientAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ChecklistFailure" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "checklistItemId" TEXT,
    "sopItemId" TEXT,
    "sopKind" "SopKind",
    "text" TEXT NOT NULL,
    "note" TEXT,
    "reviewerType" "ActorType" NOT NULL,
    "reviewerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChecklistFailure_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChecklistFailure_createdAt_idx" ON "ChecklistFailure"("createdAt");

-- CreateIndex
CREATE INDEX "ChecklistFailure_sopItemId_idx" ON "ChecklistFailure"("sopItemId");

-- CreateIndex
CREATE INDEX "ChecklistFailure_taskId_idx" ON "ChecklistFailure"("taskId");

-- AddForeignKey
ALTER TABLE "ChecklistFailure" ADD CONSTRAINT "ChecklistFailure_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;
