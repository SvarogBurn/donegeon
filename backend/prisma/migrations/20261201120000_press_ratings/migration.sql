-- Ratings on presses: a setting, a task that asks, and each press's rating and start / end times.
ALTER TABLE "User" ADD COLUMN "ratingsOn" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Task" ADD COLUMN "asksRating" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "TaskCompletion" ADD COLUMN "rating" INTEGER,
ADD COLUMN "startTime" TEXT,
ADD COLUMN "endTime" TEXT;
