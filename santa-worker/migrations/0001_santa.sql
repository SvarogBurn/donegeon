-- Secret Santa on D1: the columns of the Prisma models SantaGroup and SantaMember (backend/prisma/schema.prisma), with
-- the owner as a username (the Worker has no accounts), dates as ISO strings and booleans as 0 / 1.
CREATE TABLE "SantaGroup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ownerUsername" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "code" TEXT NOT NULL UNIQUE,
    "assignedAt" TEXT,
    "createdAt" TEXT NOT NULL
);

CREATE TABLE "SantaMember" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "groupId" TEXT NOT NULL REFERENCES "SantaGroup"("id") ON DELETE CASCADE,
    "name" TEXT NOT NULL,
    "username" TEXT,
    "email" TEXT,
    "token" TEXT NOT NULL UNIQUE,
    "wishlist" TEXT,
    "drawsId" TEXT UNIQUE REFERENCES "SantaMember"("id") ON DELETE SET NULL,
    "isOrganizer" INTEGER NOT NULL DEFAULT 0,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TEXT NOT NULL
);

CREATE INDEX "SantaMember_groupId_idx" ON "SantaMember"("groupId");

-- "moved": when the groups were brought into Donegeon's own database; from then the Worker sends its links there.
CREATE TABLE "Meta" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL
);
