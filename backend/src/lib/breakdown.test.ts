import { describe, expect, it } from "vitest";
import { BreakdownLimit, buildMessages, cleanSteps, MAX_PER_DAY, MAX_STEPS, modelsIn, stepsFrom } from "./breakdown.js";

describe("buildMessages", () => {
  it("sends the task as JSON after the rules, with only what it has", () => {
    const [system, user] = buildMessages({ title: "Clean the kitchen", existing: [] }, 3);
    expect(system!.role).toBe("system");
    expect(JSON.parse(user!.content)).toEqual({ task: "Clean the kitchen", howMany: "4 to 7 steps" });
  });

  it("names the note, the task it is under and the steps it has", () => {
    const [, user] = buildMessages({ title: "Clean the kitchen", notes: "guests at 6", parent: "Party", existing: ["Do the dishes"] }, 1);
    expect(JSON.parse(user!.content)).toEqual({ task: "Clean the kitchen", note: "guests at 6", partOf: "Party", stepsItHasAlready: ["Do the dishes"], howMany: "2 to 3 big steps" });
  });

  it("names the steps suggested before, when asked again for others", () => {
    const [, user] = buildMessages({ title: "Clean the kitchen", avoid: ["Wipe the counters"] }, 3);
    expect(JSON.parse(user!.content)).toEqual({ task: "Clean the kitchen", suggestedBefore: ["Wipe the counters"], howMany: "4 to 7 steps" });
  });
});

describe("cleanSteps", () => {
  it("takes off numbering and bullets, and drops blanks", () => {
    expect(cleanSteps(["1. Fill the sink", "- Wash the plates", "  ", "2) Dry   them"])).toEqual(["Fill the sink", "Wash the plates", "Dry them"]);
  });

  it("drops repeats and the steps the task has already, in any case", () => {
    expect(cleanSteps(["Fill the sink", "fill the sink", "Do the dishes"], ["Do the Dishes"])).toEqual(["Fill the sink"]);
  });

  it("takes off the full stop at the end, but not an ellipsis", () => {
    expect(cleanSteps(["Wipe the counters.", "Wait for it..."])).toEqual(["Wipe the counters", "Wait for it..."]);
  });

  it("keeps a number that is part of the step", () => {
    expect(cleanSteps(["2 eggs into the bowl"])).toEqual(["2 eggs into the bowl"]);
  });

  it("keeps at most MAX_STEPS, each cut to a title's length", () => {
    const steps = cleanSteps(Array.from({ length: 30 }, (_, i) => `Step ${i} ${"x".repeat(400)}`));
    expect(steps).toHaveLength(MAX_STEPS);
    expect(steps[0]).toHaveLength(300);
  });
});

describe("modelsIn", () => {
  it("reads one model or a list, spaces and empty parts left out", () => {
    expect(modelsIn("gemini-3.5-flash")).toEqual(["gemini-3.5-flash"]);
    expect(modelsIn(" gemini-3.5-flash , gemini-3.1-flash-lite,")).toEqual(["gemini-3.5-flash", "gemini-3.1-flash-lite"]);
    expect(modelsIn(undefined)).toEqual([]);
  });
});

describe("stepsFrom", () => {
  it("reads the JSON asked for, also in a fence or after a sentence", () => {
    expect(stepsFrom('{"steps": ["Fill the sink", "Wash the plates"]}')).toEqual(["Fill the sink", "Wash the plates"]);
    expect(stepsFrom('```json\n{"steps": ["Fill the sink"]}\n```')).toEqual(["Fill the sink"]);
    expect(stepsFrom('Sure! {"steps": ["Fill the sink"]}')).toEqual(["Fill the sink"]);
  });

  it("takes a plain list a line a step, without the line leading into it", () => {
    expect(cleanSteps(stepsFrom("Here are the steps:\n\n1. Fill the sink\n2. Wash the plates\n"))).toEqual(["Fill the sink", "Wash the plates"]);
  });

  it("finds nothing in nothing", () => {
    expect(stepsFrom("")).toEqual([]);
    expect(stepsFrom("  \n ")).toEqual([]);
  });
});

describe("BreakdownLimit", () => {
  const now = Date.UTC(2026, 10, 16, 12, 0, 0);

  it("lets a person ask MAX_PER_DAY times in 24 hours, then says how long to wait", () => {
    const limit = new BreakdownLimit();
    for (let i = 0; i < MAX_PER_DAY; i++) expect(limit.take("reo", now).ok).toBe(true);
    expect(limit.take("reo", now)).toEqual({ ok: false, hours: 24 });
    expect(limit.take("friend", now).ok).toBe(true);
    expect(limit.take("reo", now + 24 * 60 * 60_000).ok).toBe(true);
  });
});
