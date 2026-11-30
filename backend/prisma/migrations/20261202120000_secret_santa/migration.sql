-- Secret Santa: a group made by a user, its members (no account needed: a secret link each), and who draws whom.
CREATE TABLE "SantaGroup" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SantaGroup_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SantaMember" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "username" TEXT,
    "email" TEXT,
    "token" TEXT NOT NULL,
    "wishlist" TEXT,
    "drawsId" TEXT,
    "isOrganizer" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SantaMember_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SantaGroup_code_key" ON "SantaGroup"("code");

CREATE INDEX "SantaGroup_ownerId_idx" ON "SantaGroup"("ownerId");

CREATE UNIQUE INDEX "SantaMember_token_key" ON "SantaMember"("token");

CREATE UNIQUE INDEX "SantaMember_drawsId_key" ON "SantaMember"("drawsId");

CREATE INDEX "SantaMember_groupId_idx" ON "SantaMember"("groupId");

CREATE INDEX "SantaMember_username_idx" ON "SantaMember"("username");

ALTER TABLE "SantaGroup" ADD CONSTRAINT "SantaGroup_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SantaMember" ADD CONSTRAINT "SantaMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "SantaGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SantaMember" ADD CONSTRAINT "SantaMember_drawsId_fkey" FOREIGN KEY ("drawsId") REFERENCES "SantaMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;
