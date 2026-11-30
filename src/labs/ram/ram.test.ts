import { describe, expect, it } from "vitest";
import { Runner } from "../../engine/runner";
import { parseOps, ramEngine, SAMPLE, type RamConfig } from "./ramEngine";

const run = (source: string, kind: RamConfig["kind"] = "dram") => {
  const r = new Runner(ramEngine, { source, kind });
  for (let i = 0; i < 600 && !r.getSnapshot().frame.halted; i++) r.step();
  return r.getSnapshot();
};

describe("ram parser", () => {
  it("expands NOP counts and parses hex", () => {
    const ops = parseOps("W 0x3 0xA5\nNOP 3\nR 3");
    expect(ops.map((o) => o.kind)).toEqual(["W", "NOP", "NOP", "NOP", "R"]);
    expect(ops[0]).toMatchObject({ addr: 3, data: 0xa5 });
  });
  it("rejects bad input with a line number", () => {
    expect(() => parseOps("W 0x3")).toThrow(/Line 1/);
    expect(() => parseOps("nop\nW 16 1")).toThrow(/Line 2.*too large/);
    expect(() => parseOps("JUMP")).toThrow(/Unknown operation/);
  });
});

describe("ram engine", () => {
  it("writes then reads the same value", () => {
    const s = run("W 5 0x7E\nR 5", "sram").frame;
    expect(s.state.last!.read).toBe(0x7e);
    expect(s.state.cells[5]).toBe(0x7e);
  });
  it("dram keeps data that is read or refreshed in time (sample row 3)", () => {
    const snap = run(SAMPLE);
    const rowThreeRead = snap.history.find((f) => f.state.last?.op.kind === "R" && f.state.last.wordLine === 3 && f.state.cycle === 13)!;
    expect(rowThreeRead.state.last!.read).toBe(0xa5);
    expect(rowThreeRead.state.last!.corrupted).toBe(false);
  });
  it("dram loses a row that is not refreshed (sample row 4)", () => {
    const f = run(SAMPLE).frame;
    expect(f.state.last!.corrupted).toBe(true);
    expect(f.state.last!.read).toBe(0);
    expect(run(SAMPLE).history.some((h) => h.events.some((e) => e.kind === "decay"))).toBe(true);
  });
  it("sram never decays: same program returns the stored value", () => {
    const f = run(SAMPLE, "sram").frame;
    expect(f.state.last!.read).toBe(0x3c);
    expect(f.state.last!.corrupted).toBe(false);
  });
  it("a dram read resets the row age", () => {
    const snap = run("W 1 9\nNOP 3\nR 1");
    expect(snap.frame.state.age[1]).toBe(0);
  });
});
