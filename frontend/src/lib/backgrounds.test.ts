import { describe, expect, it } from "vitest";
import { BACKGROUNDS, calmLook, themeOf } from "./backgrounds";

describe("calmLook", () => {
  it("puts the theme's own in place of a picture and a see-through fill", () => {
    expect(calmLook("hills", "clear", "clear")).toEqual(["default", "default", "default"]);
  });
  it("keeps the plain choices", () => {
    expect(calmLook("black", "white", "black")).toEqual(["black", "white", "black"]);
    expect(calmLook("default", "default", "default")).toEqual(["default", "default", "default"]);
  });
});

describe("themeOf", () => {
  it("forces the dark theme on the green hills, whatever the OS says", () => {
    expect(themeOf(BACKGROUNDS.find((b) => b.value === "hills")!)).toBe("dark");
  });
  it("leaves the theme's own background to the OS", () => {
    expect(themeOf(BACKGROUNDS.find((b) => b.value === "default")!)).toBeUndefined();
  });
});

describe("the winter background", () => {
  it("leaves the theme to the OS", () => {
    expect(themeOf(BACKGROUNDS.find((b) => b.value === "winter")!)).toBeUndefined();
  });
  it("is a picture: Distraction free puts the theme's own in its place", () => {
    expect(calmLook("winter", "default", "default")).toEqual(["default", "default", "default"]);
  });
});
