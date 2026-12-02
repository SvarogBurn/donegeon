-- AlterTable
ALTER TABLE "SantaGroup" ADD COLUMN     "gifts" TEXT[] DEFAULT ARRAY['draw']::TEXT[],
ADD COLUMN     "wishlists" BOOLEAN NOT NULL DEFAULT true;
