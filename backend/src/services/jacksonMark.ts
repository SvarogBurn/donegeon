import { z } from "zod";
import { prisma } from "../lib/prisma.js";

/** What the assistant says it did, sent along with its change ("moved the deadline from 10.12. to 12.12."). */
export const jacksonNoteInput = z.object({ jacksonNote: z.string().trim().max(200).optional() });

/**
 * The user's assistant (JacksonBot) added or changed the task: its face and its words go on it, until the user taps
 * them away. Only for a request that says it is the assistant's (lib/changedBy); a note on the user's own change is
 * ignored.
 */
export async function markByJackson(taskId: string, body: unknown, at = new Date()) {
  const { jacksonNote } = jacksonNoteInput.parse(body ?? {});
  return prisma.task.update({
    where: { id: taskId },
    data: { jacksonAt: at, jacksonNote: jacksonNote || null },
    select: { jacksonAt: true, jacksonNote: true },
  });
}

/** The user saw what the assistant did: the mark goes. */
export async function clearJacksonMark(taskId: string) {
  await prisma.task.update({ where: { id: taskId }, data: { jacksonAt: null, jacksonNote: null } });
}
