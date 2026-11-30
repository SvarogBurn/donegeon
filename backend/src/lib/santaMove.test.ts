import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";

vi.mock("./prisma.js", () => ({ prisma: {} }));

const { markMovedForTest, planSantaMove, santaMoveGate } = await import("./santaMove.js");

const hosted = () => ({ users: new Map([["reo", "hosted-reo"]]), groupIds: new Set<string>(), codes: new Set<string>(), tokens: new Set<string>(), memberIds: new Set<string>() });
const group = (id: string, ownerUsername = "reo") => ({ id, code: `code-${id}`, ownerUsername, members: [{ id: `${id}-m1`, token: `${id}-t1` }] });

describe("planSantaMove", () => {
  it("moves a group under the owner of the same username", () => {
    expect(planSantaMove([group("g1")], hosted())).toEqual([{ groupId: "g1", action: "move", ownerId: "hosted-reo" }]);
  });

  it("takes a group already there as moved", () => {
    const there = hosted();
    there.groupIds.add("g1");
    there.codes.add("code-g1");
    expect(planSantaMove([group("g1")], there)).toEqual([{ groupId: "g1", action: "already" }]);
  });

  it("leaves a group here without its owner there, or whose links are taken", () => {
    const there = hosted();
    there.codes.add("code-g2");
    there.tokens.add("g3-t1");
    const plan = planSantaMove([group("g1", "nobody"), group("g2"), group("g3")], there);
    expect(plan.map((step) => step.action)).toEqual(["skip", "skip", "skip"]);
  });
});

function gate(method: string, path: string) {
  const res = { statusCode: 0, body: undefined as unknown, location: "" };
  const response = {
    status: (code: number) => ((res.statusCode = code), response),
    json: (body: unknown) => void (res.body = body),
    redirect: (code: number, to: string) => void ((res.statusCode = code), (res.location = to)),
  } as unknown as Response;
  let passed = false;
  santaMoveGate({ method, path, originalUrl: path } as Request, response, (() => void (passed = true)) as NextFunction);
  return { ...res, passed };
}

describe("santaMoveGate", () => {
  it("sends a moved group's pages and requests to the hosted address, and leaves the rest", () => {
    process.env.SANTA_MOVE_TO_ORIGIN = "https://donegeon.example";
    markMovedForTest({ id: "g1", code: "c1", tokens: ["t1"] });
    expect(gate("GET", "/secretsanta/me/t1")).toMatchObject({ statusCode: 302, location: "https://donegeon.example/secretsanta/me/t1" });
    expect(gate("GET", "/secretsanta/join/c1")).toMatchObject({ statusCode: 302 });
    expect(gate("GET", "/secretsanta/g1")).toMatchObject({ statusCode: 302 });
    expect(gate("GET", "/secretsanta/c1")).toMatchObject({ statusCode: 302, location: "https://donegeon.example/secretsanta/c1" });
    expect(gate("PUT", "/api/santa-link/me/t1/wishlist")).toMatchObject({ statusCode: 410 });
    expect(gate("POST", "/api/santa/g1/draw")).toMatchObject({ statusCode: 410 });
    expect(gate("GET", "/secretsanta/me/other").passed).toBe(true);
    expect(gate("GET", "/secretsanta").passed).toBe(true);
    expect(gate("GET", "/api/santa").passed).toBe(true);
    expect(gate("GET", "/api/tasks").passed).toBe(true);
  });

  it("holds Secret Santa's requests while the move runs", () => {
    markMovedForTest({ id: "g2", code: "c2", tokens: [] }, "moving");
    expect(gate("GET", "/api/santa-link/me/anything")).toMatchObject({ statusCode: 503 });
    expect(gate("GET", "/api/tasks").passed).toBe(true);
  });
});
