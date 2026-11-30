import { describe, expect, it } from "vitest";
import { Runner } from "./runner";
import { counterEngine } from "../labs/counter/engine";

describe("Runner", () => {
  it("steps back to the exact earlier state", () => {
    const r = new Runner(counterEngine, { enabled: true, start: 0 });
    const s0 = r.getSnapshot().frame.state;
    r.step(); r.step(); r.step();
    expect(r.getSnapshot().frame.state.count).toBe(3);
    r.back(); r.back(); r.back();
    expect(r.getSnapshot().frame.state).toEqual(s0);
  });

  it("replays forward identically after stepping back", () => {
    const r = new Runner(counterEngine, { enabled: true, start: 14 });
    r.step(); r.step();
    const after = r.getSnapshot().frame;
    r.back(); r.step();
    expect(r.getSnapshot().frame).toEqual(after);
  });

  it("wraps at 4 bits and emits a wrap event", () => {
    const r = new Runner(counterEngine, { enabled: true, start: 15 });
    r.step();
    const f = r.getSnapshot().frame;
    expect(f.state.count).toBe(0);
    expect(f.events.some((e) => e.kind === "wrap")).toBe(true);
  });

  it("holds when disabled", () => {
    const r = new Runner(counterEngine, { enabled: false, start: 5 });
    r.step();
    expect(r.getSnapshot().frame.state.count).toBe(5);
  });
});
