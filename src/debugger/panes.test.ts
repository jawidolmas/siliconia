import { describe, expect, it } from "vitest";
import { DEFAULT_PANES, PANE_VIEWS, place } from "./panes";

describe("debugger panes", () => {
  it("puts a view in one pane and leaves the other", () => {
    expect(place(DEFAULT_PANES, "side", "cache")).toEqual({ main: "memory", side: "cache" });
    expect(place(DEFAULT_PANES, "main", "pointers")).toEqual({ main: "pointers", side: "run" });
  });
  it("swaps when the other pane holds the view", () => {
    expect(place(DEFAULT_PANES, "side", "memory")).toEqual({ main: "run", side: "memory" });
    expect(place(DEFAULT_PANES, "main", "run")).toEqual({ main: "run", side: "memory" });
  });
  it("never shows one view twice", () => {
    let panes = DEFAULT_PANES;
    for (const v of PANE_VIEWS) for (const at of ["main", "side"] as const) {
      panes = place(panes, at, v.id);
      expect(panes[at]).toBe(v.id);
      expect(panes.main).not.toBe(panes.side);
    }
  });
});
