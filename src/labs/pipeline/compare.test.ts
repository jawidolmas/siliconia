import { describe, expect, it } from "vitest";
import { compare, summarise, type Setup } from "./compare";
import { PIPELINE_SAMPLE } from "./PipelineControls";

const FWD: Setup = { forwarding: true, branch: "not-taken" };
const SLOW: Setup = { forwarding: false, branch: "stall" };
const nested = `li x1, 0
li x5, 3
outer: li x2, 0
li x6, 4
inner: addi x2, x2, 1
bne x2, x6, inner
addi x1, x1, 1
bne x1, x5, outer
nop
nop
nop`;

describe("compare two configurations", () => {
  it("reports exact numbers for a back-to-back dependency", () => {
    const c = compare("addi x1, x0, 5\nadd x2, x1, x1", FWD, { forwarding: false, branch: "not-taken" });
    expect([c.a.cycles, c.b.cycles]).toEqual([6, 8]);
    expect([c.a.stalls, c.b.stalls]).toEqual([0, 2]);
    expect(c.faster).toBe("a");
    expect(c.cyclesSaved).toBe(2);
    expect(c.sameResult).toBe(true);
  });
  it("swapping the sides swaps the winner", () => {
    const c = compare("addi x1, x0, 5\nadd x2, x1, x1", { forwarding: false, branch: "not-taken" }, FWD);
    expect(c.faster).toBe("b");
    expect(c.cyclesSaved).toBe(2);
  });
  it("ties when both sides are the same setup", () => {
    const c = compare(PIPELINE_SAMPLE, FWD, FWD);
    expect(c.faster).toBe("tie");
    expect(c.cyclesSaved).toBe(0);
    expect(c.sameResult).toBe(true);
  });
  it("forwarding with prediction beats no forwarding with stalls on the sample, with the same answer", () => {
    const c = compare(PIPELINE_SAMPLE, FWD, SLOW);
    expect(c.faster).toBe("a");
    expect(c.cyclesSaved).toBeGreaterThan(0);
    expect(c.sameResult).toBe(true);
  });
  it("ranks branch policies on nested loops: 2-bit < 1-bit < not-taken in cycles", () => {
    const cycles = (branch: Setup["branch"]) => summarise(nested, { forwarding: true, branch }).cycles;
    expect(cycles("2-bit")).toBeLessThan(cycles("1-bit"));
    expect(cycles("1-bit")).toBeLessThan(cycles("not-taken"));
    const c = compare(nested, { forwarding: true, branch: "2-bit" }, { forwarding: true, branch: "not-taken" });
    expect([c.a.mispredicts, c.b.mispredicts]).toEqual([6, 11]);
  });
  it("keeps every state so diagrams can be drawn", () => {
    const r = summarise("addi x1, x0, 1", FWD);
    expect(r.states).toHaveLength(r.cycles + 1);
    expect(r.finishedBy).toBe("program");
  });
  it("refuses to rank when the program has an assembler error", () => {
    const c = compare("foo x1", FWD, SLOW);
    expect(c.a.finishedBy).toBe("error");
    expect(c.a.error).toMatch(/Line 1/);
    expect([c.faster, c.cyclesSaved, c.sameResult]).toEqual(["tie", 0, false]);
  });
  it("refuses to rank when a side hits the cycle limit", () => {
    const c = compare("l: j l", FWD, SLOW);
    expect(c.a.finishedBy).toBe("limit");
    expect(c.faster).toBe("tie");
    expect(c.sameResult).toBe(false);
  });
  it("reports a data-memory fault as an error", () => {
    expect(summarise("lw x1, 2(x0)", FWD).finishedBy).toBe("error");
  });
});
