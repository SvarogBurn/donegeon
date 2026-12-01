-- AlterTable
ALTER TABLE "SantaGroup" ADD COLUMN     "wishPicks" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "SantaMember" ADD COLUMN     "pairedId" TEXT;

-- CreateTable
CREATE TABLE "SantaExclusion" (
    "giverId" TEXT NOT NULL,
    "getterId" TEXT NOT NULL,

    CONSTRAINT "SantaExclusion_pkey" PRIMARY KEY ("giverId","getterId")
);

-- CreateIndex
CREATE UNIQUE INDEX "SantaMember_pairedId_key" ON "SantaMember"("pairedId");

-- CreateIndex
CREATE INDEX "SantaExclusion_getterId_idx" ON "SantaExclusion"("getterId");

-- AddForeignKey
ALTER TABLE "SantaMember" ADD CONSTRAINT "SantaMember_pairedId_fkey" FOREIGN KEY ("pairedId") REFERENCES "SantaMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SantaExclusion" ADD CONSTRAINT "SantaExclusion_giverId_fkey" FOREIGN KEY ("giverId") REFERENCES "SantaMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SantaExclusion" ADD CONSTRAINT "SantaExclusion_getterId_fkey" FOREIGN KEY ("getterId") REFERENCES "SantaMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;
