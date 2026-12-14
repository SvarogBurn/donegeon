-- Finished tasks swapped for slim records after DONE_KEPT_DAYS (src/lib/archive.ts), for accounts with deleteOldDone on:
-- every account, existing ones too, starts with it on.
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "deleteOldDone" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "DoneRecord" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "parentId" TEXT,
    "listId" TEXT,
    "startDate" TEXT,
    "deadlineDate" TEXT,
    "deadlineType" "DeadlineType",
    "completedOn" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL,
    "goalIds" TEXT[],
    "tagIds" TEXT[],

    CONSTRAINT "DoneRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DoneRecord_userId_idx" ON "DoneRecord"("userId");

-- CreateIndex
CREATE INDEX "DoneRecord_listId_idx" ON "DoneRecord"("listId");

-- CreateIndex
CREATE INDEX "Task_completedOn_idx" ON "Task"("completedOn");

-- AddForeignKey
ALTER TABLE "DoneRecord" ADD CONSTRAINT "DoneRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoneRecord" ADD CONSTRAINT "DoneRecord_listId_fkey" FOREIGN KEY ("listId") REFERENCES "List"("id") ON DELETE CASCADE ON UPDATE CASCADE;

