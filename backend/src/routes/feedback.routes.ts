import { Router } from "express";
import { z } from "zod";
import { FEEDBACK_PER_DAY } from "../../../shared/constants.js";
import { FEEDBACK_KINDS } from "../../../shared/enums.js";
import { isDev } from "../lib/devs.js";
import { HttpError } from "../lib/httpError.js";
import { prisma } from "../lib/prisma.js";
import { userId } from "../middleware/requireAuth.js";

const feedback = z.object({
  kind: z.enum(FEEDBACK_KINDS),
  subject: z.string().trim().max(120, "Subject must be at most 120 characters"),
  message: z.string().trim().min(1, "Write a message first").max(4000, "Message must be at most 4000 characters"),
});

export const feedbackRouter = Router();

// The suggestion box on the user's page: kept, and shown only to the developers. FEEDBACK_PER_DAY in any 24 hours, as
// each letter is 1 exp.
feedbackRouter.post("/", async (req, res) => {
  const letter = feedback.parse(req.body);
  const sent = await prisma.feedback.count({ where: { userId: userId(req), createdAt: { gte: new Date(Date.now() - 24 * 60 * 60_000) } } });
  if (sent >= FEEDBACK_PER_DAY) throw new HttpError(409, `You can send ${FEEDBACK_PER_DAY} letters a day. Thank you for all of them! Try again tomorrow.`);
  await prisma.feedback.create({ data: { ...letter, userId: userId(req) } });
  res.status(204).end();
});

// How many letters the user has sent: each is 1 exp for their character.
feedbackRouter.get("/sent", async (req, res) => {
  res.json({ count: await prisma.feedback.count({ where: { userId: userId(req) } }) });
});

// The inbox on a developer's page: every letter with who sent it, newest first.
feedbackRouter.get("/", async (req, res) => {
  const reader = await prisma.user.findUnique({ where: { id: userId(req) }, select: { username: true } });
  if (!reader || !isDev(reader.username)) throw new HttpError(403, "Only the developers can read the mail");
  const letters = await prisma.feedback.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, kind: true, subject: true, message: true, createdAt: true, user: { select: { username: true } } },
  });
  res.json(letters.map(({ user, ...letter }) => ({ ...letter, username: user.username })));
});
