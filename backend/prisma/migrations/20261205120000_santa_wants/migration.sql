-- AlterTable
ALTER TABLE "SantaMember" ADD COLUMN     "wantedAt" TIMESTAMP(3),
ADD COLUMN     "wantsId" TEXT;

-- CreateIndex
CREATE INDEX "SantaMember_wantsId_idx" ON "SantaMember"("wantsId");

-- AddForeignKey
ALTER TABLE "SantaMember" ADD CONSTRAINT "SantaMember_wantsId_fkey" FOREIGN KEY ("wantsId") REFERENCES "SantaMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;
