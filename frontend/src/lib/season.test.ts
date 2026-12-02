import { describe, expect, it } from "vitest";
import { isWinter, winterOffIn, winterShown } from "./season";

describe("isWinter", () => {
  it("runs from 1 December to 9 January, both in", () => {
    expect(isWinter("2026-11-30")).toBe(false);
    expect(isWinter("2026-12-01")).toBe(true);
    expect(isWinter("2026-12-24")).toBe(true);
    expect(isWinter("2026-12-31")).toBe(true);
    expect(isWinter("2027-01-01")).toBe(true);
    expect(isWinter("2027-01-09")).toBe(true);
    expect(isWinter("2027-01-10")).toBe(false);
  });
  it("comes back every year", () => {
    expect(isWinter("2031-12-05")).toBe(true);
    expect(isWinter("2031-07-05")).toBe(false);
    expect(isWinter("2032-02-01")).toBe(false);
  });
});

describe("winterOffIn", () => {
  it("is off only when switched off", () => {
    expect(winterOffIn({ winterOff: true })).toBe(true);
    expect(winterOffIn({ winterOff: ["snow"] })).toBe(false);
    expect(winterOffIn({})).toBe(false);
    expect(winterOffIn(undefined)).toBe(false);
  });
});

describe("winterShown", () => {
  it("shows in season unless switched off or in Distraction free", () => {
    expect(winterShown("2026-12-02", {})).toBe(true);
    expect(winterShown("2026-12-02", { winterOff: true })).toBe(false);
    expect(winterShown("2026-12-02", { calm: true })).toBe(false);
    expect(winterShown("2027-01-10", {})).toBe(false);
  });
});
