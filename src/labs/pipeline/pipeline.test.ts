import { describe, expect, it } from "vitest";
import { Runner } from "../../engine/runner";
import { cpuEngine } from "../cpu/engine";
import { REF_PROGRAMS } from "../cpu/programs";
import { pipelineEngine, type BranchPolicy, type PipelineConfig } from "./engine";

const cfg = (source: string, o: Partial<PipelineConfig> = {}): PipelineConfig => ({ source, forwarding: true, branch: "not-taken", hazardDetection: true, ...o });
const run = (config: PipelineConfig) => {
  const r = new Runner(pipelineEngine, config);
  for (let i = 0; i < 2100 && !r.getSnapshot().frame.halted; i++) r.step();
  return r.getSnapshot().frame.state;
};
const runCpu = (source: string) => {
  const r = new Runner(cpuEngine, { source, fault: "none" });
  for (let i = 0; i < 600 && !r.getSnapshot().frame.halted; i++) r.step();
  return r.getSnapshot().frame.state;
};

describe("pipeline: same answers as the single-cycle CPU", () => {
  const modes: [boolean, BranchPolicy][] = (["not-taken", "stall", "1-bit", "2-bit"] as BranchPolicy[]).flatMap((b) => [[true, b], [false, b]] as [boolean, BranchPolicy][]);
  for (const p of REF_PROGRAMS) {
    for (const [forwarding, branch] of modes) {
      it(`${p.id}, forwarding ${forwarding ? "on" : "off"}, branch ${branch}`, () => {
        const s = run(cfg(p.source, { forwarding, branch }));
        const ref = runCpu(p.source);
        expect(s.error).toBeNull();
        expect(s.regs).toEqual(ref.regs);
        expect(s.mem).toEqual(ref.mem);
        expect(s.stats.retired).toBe(ref.cycle);
      });
    }
  }
});

describe("pipeline: exact cycle counts", () => {
  const indep = "addi x1, x0, 1\naddi x2, x0, 2\naddi x3, x0, 3\naddi x4, x0, 4";
  it("n independent instructions take n + 4 cycles", () => {
    for (const forwarding of [true, false]) {
      const s = run(cfg(indep, { forwarding }));
      expect(s.cycle).toBe(8);
      expect(s.stats.stalls).toBe(0);
    }
  });
  it("back-to-back dependency: free with forwarding, 2 stalls without", () => {
    const src = "addi x1, x0, 5\nadd x2, x1, x1";
    const on = run(cfg(src));
    const off = run(cfg(src, { forwarding: false }));
    expect([on.cycle, on.stats.stalls, on.regs[2]]).toEqual([6, 0, 10]);
    expect([off.cycle, off.stats.stalls, off.regs[2]]).toEqual([8, 2, 10]);
  });
  it("dependency at distance 2: 1 stall without forwarding", () => {
    const src = "addi x1, x0, 5\nnop\nadd x2, x1, x1";
    const off = run(cfg(src, { forwarding: false }));
    expect([off.cycle, off.stats.stalls, off.regs[2]]).toEqual([8, 1, 10]);
    expect(run(cfg(src)).stats.stalls).toBe(0);
  });
  it("dependency at distance 3: no stall even without forwarding", () => {
    const off = run(cfg("addi x1, x0, 5\nnop\nnop\nadd x2, x1, x1", { forwarding: false }));
    expect([off.stats.stalls, off.regs[2]]).toEqual([0, 10]);
  });
  it("load-use costs one stall even with forwarding", () => {
    const src = "addi x1, x0, 7\nsw x1, 0(x0)\nlw x2, 0(x0)\nadd x3, x2, x2";
    const s = run(cfg(src));
    expect(s.regs[3]).toBe(14);
    expect(s.stats.stalls).toBe(1);
    expect(s.cycle).toBe(4 + 4 + 1);
  });
  it("taken branch squashes two instructions; not taken costs nothing", () => {
    const taken = run(cfg("addi x1, x0, 1\nbne x1, x0, end\naddi x2, x0, 9\naddi x3, x0, 9\nend: addi x4, x0, 4"));
    expect(taken.regs[2]).toBe(0);
    expect(taken.regs[3]).toBe(0);
    expect(taken.regs[4]).toBe(4);
    expect(taken.stats.flushed).toBe(2);
    const not = run(cfg("addi x1, x0, 0\nbne x1, x0, end\naddi x2, x0, 9\nend: addi x4, x0, 4"));
    expect(not.stats.flushed).toBe(0);
    expect(not.regs[2]).toBe(9);
  });
  it("stall policy waits two cycles on every branch, taken or not", () => {
    const s = run(cfg("addi x1, x0, 0\nbne x1, x0, end\naddi x2, x0, 9\nend: addi x4, x0, 4", { branch: "stall" }));
    expect(s.stats.flushed).toBe(0);
    expect(s.cycle).toBe(4 + 4 + 2);
  });
  it("jal flushes two and writes the link value", () => {
    const s = run(cfg("jal x1, skip\naddi x2, x0, 9\naddi x3, x0, 9\nskip: addi x4, x0, 4"));
    expect([s.regs[1], s.regs[2], s.regs[3], s.regs[4], s.stats.flushed]).toEqual([4, 0, 0, 4, 2]);
  });
});

describe("pipeline: broken hazard handling gives wrong answers", () => {
  it("no forwarding and no interlock reads a stale register", () => {
    const s = run(cfg("addi x1, x0, 5\nadd x2, x1, x1", { forwarding: false, hazardDetection: false }));
    expect(s.regs[2]).toBe(0);
  });
  it("forwarding without the load-use stall reads stale data", () => {
    const s = run(cfg("addi x1, x0, 7\nsw x1, 0(x0)\nlw x2, 0(x0)\nadd x3, x2, x2", { hazardDetection: false }));
    expect(s.regs[3]).not.toBe(14);
  });
});

describe("pipeline: engine contract", () => {
  it("is deterministic and keeps every frame replayable", () => {
    const a = run(cfg(REF_PROGRAMS[0].source));
    const b = run(cfg(REF_PROGRAMS[0].source));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
  });
  it("reports stage occupancy and bubbles", () => {
    const r = new Runner(pipelineEngine, cfg("addi x1, x0, 5\nadd x2, x1, x1", { forwarding: false }));
    r.step(); r.step(); r.step();
    const st = r.getSnapshot().frame.state.stages!;
    expect(st.map((v) => v.kind)).toEqual(["bubble", "inst", "inst", "bubble", "bubble"]);
    r.step();
    const next = r.getSnapshot().frame.state.stages!;
    expect(next[2]).toEqual({ kind: "bubble", reason: "stall" });
  });
  it("during a stall, IF keeps the same next instruction and ID keeps the stalled one", () => {
    const r = new Runner(pipelineEngine, cfg("addi x1, x0, 5\nadd x2, x1, x1\nnop", { forwarding: false }));
    r.step(); r.step();
    r.step();
    const a = r.getSnapshot().frame.state.stages!;
    r.step();
    const b = r.getSnapshot().frame.state.stages!;
    const seq = (v: (typeof a)[number]) => (v.kind === "inst" ? v.inst.seq : -1);
    expect(seq(a[0])).toBe(seq(b[0]));
    expect(seq(a[1])).toBe(seq(b[1]));
    expect(seq(a[0])).toBe(3);
  });
  it("shows an assembler error instead of running", () => {
    const s = run(cfg("foo x1"));
    expect(s.error).toMatch(/Line 1/);
  });
  it("stops with a message on a bad data address", () => {
    const r = new Runner(pipelineEngine, cfg("lw x1, 2(x0)"));
    for (let i = 0; i < 10 && !r.getSnapshot().frame.halted; i++) r.step();
    expect(r.getSnapshot().frame.events.some((e) => e.kind === "fault")).toBe(true);
  });
});

describe("pipeline: dynamic branch prediction", () => {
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
  const mis = (branch: BranchPolicy) => run(cfg(nested, { branch })).stats.mispredicts;
  it("counts mispredicts exactly on nested loops: not-taken 11, 1-bit 8, 2-bit 6", () => {
    expect(mis("not-taken")).toBe(11);
    expect(mis("1-bit")).toBe(8);
    expect(mis("2-bit")).toBe(6);
  });
  it("every policy computes the same result", () => {
    for (const b of ["stall", "not-taken", "1-bit", "2-bit"] as BranchPolicy[]) {
      const s = run(cfg(nested, { branch: b }));
      expect([s.regs[1], s.regs[2]]).toEqual([3, 4]);
    }
  });
  it("fewer mispredicts means fewer cycles", () => {
    const cycles = (b: BranchPolicy) => run(cfg(nested, { branch: b })).cycle;
    expect(cycles("2-bit")).toBeLessThan(cycles("1-bit"));
    expect(cycles("1-bit")).toBeLessThan(cycles("not-taken"));
  });
  it("each mispredict squashes two instructions", () => {
    const s = run(cfg(nested, { branch: "2-bit" }));
    expect(s.stats.flushed).toBe(2 * s.stats.mispredicts);
  });
  it("a correctly predicted taken branch has no penalty", () => {
    const loop = "li x1, 0\nli x2, 6\nl: addi x1, x1, 1\nbne x1, x2, l\nnop\nnop\nnop";
    const s = run(cfg(loop, { branch: "1-bit" }));
    expect(s.stats.mispredicts).toBe(2);
    expect(s.stats.flushed).toBe(4);
  });
  it("the table is part of the saved state", () => {
    const s = run(cfg(nested, { branch: "2-bit" }));
    expect(Object.keys(s.predictor).length).toBe(2);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
  it("stall and not-taken never use the table", () => {
    expect(Object.keys(run(cfg(nested, { branch: "not-taken" })).predictor)).toHaveLength(0);
    expect(run(cfg(nested, { branch: "stall" })).stats.mispredicts).toBe(0);
  });
});
describe("pipeline: redirect beats stall", () => {
  it("an instruction stalled in ID on the wrong path is squashed, not counted as a stall", () => {
    const src = "addi x2, x0, 5\nbeq x0, x0, end\nadd x3, x2, x2\naddi x4, x0, 1\nend: addi x5, x0, 7";
    const s = run(cfg(src, { forwarding: false }));
    expect([s.regs[3], s.regs[4], s.regs[5]]).toEqual([0, 0, 7]);
    expect(s.stats.stalls).toBe(0);
    expect(s.stats.flushed).toBe(2);
  });
});