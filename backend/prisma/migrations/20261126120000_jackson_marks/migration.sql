-- The user's assistant (JacksonBot) marks what it changed, and its face for that mark.
ALTER TABLE "Task" ADD COLUMN "jacksonAt" TIMESTAMP(3),
ADD COLUMN "jacksonNote" TEXT;

ALTER TABLE "User" ADD COLUMN "helperIcon" TEXT,
ADD COLUMN "helperIconAt" TIMESTAMP(3);
