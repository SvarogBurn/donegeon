import { z } from "zod";
import { HttpError } from "./httpError.js";

/**
 * A task to split into steps: its title, its note, the task it is under, and the subtasks it has already; `avoid` the
 * steps suggested last time, when it is asked again for others.
 */
export interface BreakdownTask {
  title: string;
  notes?: string;
  parent?: string;
  existing?: string[];
  avoid?: string[];
}

/** How finely to split it, 1 (a few big steps) to 5 (many tiny ones). */
export const DETAILS = [1, 2, 3, 4, 5] as const;
export const DEFAULT_DETAIL = 3;
const STEPS_FOR: Record<number, string> = {
  1: "2 to 3 big steps",
  2: "3 to 5 steps",
  3: "4 to 7 steps",
  4: "6 to 10 small steps",
  5: "8 to 15 tiny steps, each one easy to start right away",
};
/** At most this many steps are kept, each cut to the title limit. */
export const MAX_STEPS = 15;
const MAX_TITLE = 300;
/** Per model: with two in AI_MODEL both are asked within a minute. */
const TIMEOUT_MS = 20_000;
export const NOT_SET_UP = "Task breakdown isn't set up on this server";
/**
 * What the app hears when the AI failed. Not 502, 503 or 504, nor for "not set up" (501): the app takes those for
 * the host answering for a server that is asleep, and asks again.
 */
const AI_FAILED = 500;

const SYSTEM = [
  "You split one task from someone's to-do list into the steps that get it done, for a person who finds starting hard.",
  "Each step is one short, concrete action written as an instruction (\"Fill the sink with hot water\"), in the language the task is written in.",
  "Steps follow the order they would be done in. No numbering, no bullets, no markdown, no emoji, no explanations.",
  "If the task already has steps, suggest only the ones still missing, and never repeat one.",
  "If you are given steps suggested before, they weren't wanted: split the task another way, not the same steps reworded.",
  'Answer with JSON only: {"steps": ["...", "..."]}.',
].join(" ");

/** The messages sent for one breakdown: the rules, then the task as JSON (the user's text stays data, not instructions). */
export function buildMessages(task: BreakdownTask, detail: number) {
  const about = {
    task: task.title,
    ...(task.notes && { note: task.notes }),
    ...(task.parent && { partOf: task.parent }),
    ...(task.existing?.length && { stepsItHasAlready: task.existing }),
    ...(task.avoid?.length && { suggestedBefore: task.avoid }),
    howMany: STEPS_FOR[detail] ?? STEPS_FOR[DEFAULT_DETAIL],
  };
  return [
    { role: "system", content: SYSTEM },
    { role: "user", content: JSON.stringify(about) },
  ];
}

/**
 * The steps as they will be titles: numbering and bullets the model added anyway taken off, and the full stop at the
 * end (a title has none; "etc..." keeps its dots); blanks and repeats dropped.
 */
export function cleanSteps(steps: string[], existing: string[] = []): string[] {
  const seen = new Set(existing.map((title) => title.trim().toLowerCase()));
  const kept: string[] = [];
  for (const step of steps) {
    const title = step
      .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/(?<!\.)\.$/, "")
      .slice(0, MAX_TITLE);
    if (!title || seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    kept.push(title);
    if (kept.length === MAX_STEPS) break;
  }
  return kept;
}

const reply = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string().nullish() }) })).min(1) });
const stepsJson = z.object({ steps: z.array(z.string()) });

/**
 * The steps in the AI's answer: the JSON asked for, even inside a ```json fence or after a sentence; failing that, one
 * step a line, for a model that wrote a plain list instead (cleanSteps takes its bullets off).
 */
export function stepsFrom(content: string): string[] {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      return stepsJson.parse(JSON.parse(content.slice(start, end + 1))).steps;
    } catch {
      // Not the JSON asked for: read it as lines.
    }
  }
  // A fence, or a line that only leads into the list ("Here are the steps:"), is no step.
  return content.split("\n").filter((line) => line.trim() && !line.trim().startsWith("```") && !line.trim().endsWith(":"));
}

/** Whether a key and a model are set: without them the feature says it isn't set up. */
export const breakdownSetUp = () => Boolean(process.env.AI_API_KEY && process.env.AI_MODEL);

/** The models AI_MODEL names, in the order they are tried ("gemini-3.5-flash,gemini-3.1-flash-lite"). */
export const modelsIn = (setting: string | undefined) => (setting ?? "").split(",").map((model) => model.trim()).filter(Boolean);

/**
 * Asks the AI for a task's steps. Any provider with an OpenAI-style /chat/completions does (Gemini, Groq): AI_BASE_URL,
 * AI_API_KEY and AI_MODEL say which. AI_MODEL may name several models: when one fails (Google answers a model in high
 * demand with 503, or not at all), the next is asked, and the app hears the last one's error.
 */
export async function suggestSteps(task: BreakdownTask, detail: number): Promise<string[]> {
  const key = process.env.AI_API_KEY;
  const models = modelsIn(process.env.AI_MODEL);
  if (!key || models.length === 0) throw new HttpError(501, NOT_SET_UP);
  let failed = new HttpError(AI_FAILED, "The AI couldn't answer just now: try again");
  for (const model of models) {
    try {
      return await askModel(key, model, task, detail);
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      failed = error;
    }
  }
  throw failed;
}

/** One model's steps for the task; an answer that gives none is asked again once. */
async function askModel(key: string, model: string, task: BreakdownTask, detail: number): Promise<string[]> {
  const base = process.env.AI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai";
  // How much the model thinks first: Gemini's newer Flash models think by default and can take long. Only sent when set,
  // as models that don't think (Groq's Llama) refuse the field.
  const effort = process.env.AI_REASONING_EFFORT;
  const body = JSON.stringify({
    model,
    ...(effort && { reasoning_effort: effort }),
    // No response_format: the prompt asks for JSON, and stepsFrom reads whatever comes back, from any provider.
    messages: buildMessages(task, detail),
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    const start = performance.now();
    try {
      res = await fetch(`${base.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        console.error(`Task breakdown: ${model} gave no answer in ${TIMEOUT_MS / 1000} s`);
        throw new HttpError(AI_FAILED, "The AI took too long to answer: try again");
      }
      // A wrong address, no connection, DNS or TLS: what went wrong is in the error's cause, printed with it.
      console.error("Task breakdown: couldn't reach the AI:", error);
      throw new HttpError(AI_FAILED, "Couldn't reach the AI: try again");
    }
    console.log(`Task breakdown: ${model} answered ${res.status} in ${Math.round(performance.now() - start)}ms`);
    // The free quota is one for the whole app: when it is used up, it is for everyone until it fills again.
    if (res.status === 429) throw new HttpError(429, "The free AI is busy or used up for now: try again later");
    // Google's answer for a model in high demand (gemini-3.8-flash, 2026-11-16).
    if (res.status === 503) throw new HttpError(429, "The AI is busy right now: try again in a minute");
    if (!res.ok) {
      console.error(`Task breakdown: ${model} answered ${res.status}:`, (await res.text()).slice(0, 500));
      throw new HttpError(AI_FAILED, "The AI couldn't answer just now: try again");
    }
    const content = reply.safeParse(await res.json()).data?.choices[0]?.message.content;
    const steps = cleanSteps(stepsFrom(content ?? ""), task.existing);
    if (steps.length) return steps;
  }
  throw new HttpError(AI_FAILED, "The AI's answer made no tasks: try again");
}

/** Breakdowns one person may ask for in a day; the free quota is shared by everyone. */
export const MAX_PER_DAY = 40;
const DAY_MS = 24 * 60 * 60_000;

/**
 * Counts each person's breakdowns over the last 24 hours, in this process's memory (it starts again with the server,
 * which for one small server is enough, as for LoginLimit).
 */
export class BreakdownLimit {
  private used = new Map<string, number[]>();

  /** Takes one breakdown for this person, or says how many hours until they may ask again. */
  take(userId: string, now = Date.now()): { ok: true } | { ok: false; hours: number } {
    const times = (this.used.get(userId) ?? []).filter((time) => now - time < DAY_MS);
    if (times.length >= MAX_PER_DAY) {
      this.used.set(userId, times);
      return { ok: false, hours: Math.ceil((times[0]! + DAY_MS - now) / 3_600_000) };
    }
    times.push(now);
    this.used.set(userId, times);
    return { ok: true };
  }
}
