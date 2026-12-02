import { describe, expect, it } from "vitest";
import {
  arrange,
  collapsedOn,
  EMPTY_LAYOUT,
  hiddenOn,
  normalizeLayout,
  pinnedOn,
  togglePin,
  withArrangement,
  withCollapsed,
  withHidden,
  type DashboardLayout,
} from "./tileLayout";

const keys = ["today", "list:a", "list:b", "newList", "deadlines", "pressure", "cal:month", "goals", "tags", "done"];

describe("arrange where nothing was arranged", () => {
  it("spreads the tiles over the columns that fit, each to the shortest; hiding one moves no other", () => {
    const columns = [
      ["today", "newList", "cal:month"],
      ["list:a", "deadlines", "tags"],
      ["list:b", "pressure", "goals", "done"],
    ];
    expect(arrange(EMPTY_LAYOUT, 3, keys, keys, true).columns).toEqual(columns);
    expect(arrange({ ...EMPTY_LAYOUT, hidden: ["done", "tags", "newList", "goals"] }, 3, keys, keys, true).columns).toEqual(columns);
    // Without `spreads` (the Stats page): one column, as before.
    expect(arrange(EMPTY_LAYOUT, 3, keys).columns).toEqual([keys]);
  });

  it("on a phone, Today first", () => {
    expect(arrange(EMPTY_LAYOUT, 1, ["list:a", "today", "goals"]).columns).toEqual([["today", "list:a", "goals"]]);
  });

  it("on a phone with only the wide arrangement saved, Today still first; one arranged on a phone keeps its place", () => {
    const wide: DashboardLayout = { pinned: [], byColumns: { wide: [["list:a", "goals"], ["today"]] } };
    expect(arrange(wide, 1, ["list:a", "goals", "today"]).columns).toEqual([["today", "list:a", "goals"]]);
    const phone: DashboardLayout = { pinned: [], byColumns: { phone: [["list:a", "today"]] } };
    expect(arrange(phone, 1, ["list:a", "today"]).columns).toEqual([["list:a", "today"]]);
  });

  it("a saved arrangement is kept as it was", () => {
    const wide: DashboardLayout = { pinned: [], byColumns: { wide: [["deadlines", "today", "list:a"]] } };
    expect(arrange(wide, 3, ["deadlines", "today", "list:a"]).columns).toEqual([["deadlines", "today", "list:a"]]);
  });
});

describe("a phone's own pinned, minimized and folded boxes", () => {
  const shared: DashboardLayout = { pinned: ["today"], hidden: ["goals"], collapsed: [], byColumns: {} };

  it("a layout saved before they were kept apart reads the same on both screens", () => {
    expect(hiddenOn(shared, "phone")).toEqual(["goals"]);
    expect(hiddenOn(shared, "wide")).toEqual(["goals"]);
    expect(pinnedOn(shared, "phone")).toEqual(["today"]);
  });

  it("a box minimized on the phone stays shown on a wide screen", () => {
    const next = withHidden(shared, "deadlines", true, "phone");
    expect(hiddenOn(next, "phone")).toEqual(["goals", "deadlines"]);
    expect(hiddenOn(next, "wide")).toEqual(["goals"]);
  });

  it("a box minimized on a wide screen leaves the phone as it was, even one that followed the wide screen until then", () => {
    const next = withHidden(shared, "tags", true, "wide");
    expect(hiddenOn(next, "wide")).toEqual(["goals", "tags"]);
    expect(hiddenOn(next, "phone")).toEqual(["goals"]);
    const again = withHidden(withHidden(next, "done", true, "phone"), "goals", false, "wide");
    expect(hiddenOn(again, "wide")).toEqual(["tags"]);
    expect(hiddenOn(again, "phone")).toEqual(["goals", "done"]);
  });

  it("with no screen named, a box is shown again on both", () => {
    const apart = withHidden(withHidden(shared, "deadlines", true, "phone"), "deadlines", true, "wide");
    const next = withHidden(apart, "deadlines", false);
    expect(hiddenOn(next, "phone")).toEqual(["goals"]);
    expect(hiddenOn(next, "wide")).toEqual(["goals"]);
    // While the phone still follows the wide screen, it isn't given a copy of its own.
    expect(withHidden(shared, "goals", false).phone).toBeUndefined();
  });

  it("folding is kept per screen too", () => {
    const next = withCollapsed(shared, "today", true, "phone");
    expect(collapsedOn(next, "phone")).toEqual(["today"]);
    expect(collapsedOn(next, "wide")).toEqual([]);
  });

  it("a box pinned on the phone isn't pinned on a wide screen, nor the other way round", () => {
    const keys = ["today", "list:a", "deadlines"];
    const onPhone = withArrangement(shared, 1, togglePin(arrange(shared, 1, keys), "list:a"));
    expect(arrange(onPhone, 1, keys).pinned).toEqual(["today", "list:a"]);
    expect(arrange(onPhone, 3, keys).pinned).toEqual(["today"]);
    const onWide = withArrangement(onPhone, 3, togglePin(arrange(onPhone, 3, keys), "today"));
    expect(arrange(onWide, 3, keys).pinned).toEqual([]);
    expect(arrange(onWide, 1, keys).pinned).toEqual(["today", "list:a"]);
  });

  it("normalizing keeps the phone's own", () => {
    const next = withHidden(shared, "deadlines", true, "phone");
    expect(normalizeLayout(next).phone).toEqual({ hidden: ["goals", "deadlines"] });
  });
});
