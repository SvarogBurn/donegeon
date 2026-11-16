import { Router } from "express";
import { z } from "zod";
import { BreakdownLimit, breakdownSetUp, DEFAULT_DETAIL, MAX_PER_DAY, NOT_SET_UP, suggestSteps } from "../lib/breakdown.js";
import { HttpError } from "../lib/httpError.js";
import { userId } from "../middleware/requireAuth.js";

const breakdown = z.object({
  title: z.string().trim().min(1, "A task needs a title to break down").max(300, "Title must be at most 300 characters"),
  notes: z.string().max(5000).optional(),
  parent: z.string().max(300).optional(),
  existing: z.array(z.string().max(300)).max(50).optional(),
  avoid: z.array(z.string().max(300)).max(50).optional(),
  detail: z.number().int().min(1).max(5).default(DEFAULT_DETAIL),
});

/** Breakdowns asked for, per person (see BreakdownLimit). */
const limit = new BreakdownLimit();

export const breakdownRouter = Router();

// !breakdown and the ⋯ menu's "Break it down": steps suggested for a task. Nothing is saved; the app adds the ones kept.
breakdownRouter.post("/", async (req, res) => {
  const { detail, ...task } = breakdown.parse(req.body);
  if (!breakdownSetUp()) throw new HttpError(501, NOT_SET_UP);
  const taken = limit.take(userId(req));
  if (!taken.ok) throw new HttpError(429, `That's ${MAX_PER_DAY} breakdowns today: more in ${taken.hours} h`);
  res.json({ steps: await suggestSteps(task, detail) });
});
