import type { Request, Response } from "express";
import { describe, expect, it } from "vitest";
import { changedByMiddleware } from "./changedBy.js";
import { jacksonNoteInput } from "../services/jacksonMark.js";

const request = (header?: string) => ({ get: (name: string) => (name === "X-Changed-By" ? header : undefined) }) as unknown as Request;

describe("changedByMiddleware", () => {
  it("marks only a request that says it is the assistant's", () => {
    for (const [header, expected] of [["jackson", true], [undefined, false], ["Jackson", false], ["someone", false]] as const) {
      const req = request(header);
      changedByMiddleware(req, {} as Response, () => {});
      expect(req.byJackson).toBe(expected);
    }
  });
});

describe("the assistant's note", () => {
  it("is short, and may be left out", () => {
    expect(jacksonNoteInput.parse({ jacksonNote: "  moved the deadline from 10.12. to 12.12. " }).jacksonNote).toBe("moved the deadline from 10.12. to 12.12.");
    expect(jacksonNoteInput.parse({}).jacksonNote).toBeUndefined();
    expect(() => jacksonNoteInput.parse({ jacksonNote: "x".repeat(201) })).toThrow();
  });
});
