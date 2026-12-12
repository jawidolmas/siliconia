import { describe, expect, it } from "vitest";
import { LAB_GROUPS, labPickerGroups, labs } from "./registry";

describe("lab picker", () => {
  const options = labPickerGroups().flatMap((g) => g.options);
  it("offers every lab except hidden ones, once each", () => {
    const shown = labs.filter((l) => !l.hidden).map((l) => l.id).sort();
    expect(options.map((o) => o.value).sort()).toEqual(shown);
  });
  it("hides the counter engine test from learners", () => expect(options.some((o) => o.value === "counter")).toBe(false));
  it("orders groups and labs as in the design doc", () => {
    expect(labPickerGroups().map((g) => g.label)).toEqual([...LAB_GROUPS]);
    expect(options.map((o) => o.value)).toEqual(["cpu", "pipeline", "ram", "cache", "logic", "sequential", "techmap", "builder"]);
  });
  it("opens the CPU lab by default", () => expect(labs[0].id).toBe("cpu"));
});
