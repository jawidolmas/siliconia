import { describe, expect, it } from "vitest";
import { Runner } from "../../engine/runner";
import { buildDiagram } from "./diagram";
import { pipelineEngine, type PipelineConfig } from "./engine";
import { PIPELINE_DEFAULT, PIPELINE_SAMPLE } from "./PipelineControls";

const states = (config: PipelineConfig, steps = 100) => {
  const r = new Runner(pipelineEngine, config);
  for (let i = 0; i < steps && !r.getSnapshot().frame.halted; i++) r.step();
  return r.getSnapshot().history.map((f) => f.state);
};
const cfg = (source: string, o: Partial<PipelineConfig> = {}): PipelineConfig => ({ ...PIPELINE_DEFAULT, source, ...o });
const line = (row: { cells: ({ stage: string; stalled: boolean } | null)[] }) => row.cells.map((c) => (c ? c.stage + (c.stalled ? "*" : "") : ".")).join(" ");

describe("pipeline diagram", () => {
  it("matches the textbook picture for two independent instructions", () => {
    const d = buildDiagram(states(cfg("addi x1, x0, 1\naddi x2, x0, 2")));
    expect(d.rows.map(line)).toEqual(["IF ID EX MEM WB .", ". IF ID EX MEM WB"]);
  });
  it("shows a two-cycle stall without forwarding", () => {
    const d = buildDiagram(states(cfg("addi x1, x0, 5\nadd x2, x1, x1", { forwarding: false })));
    expect(d.rows.map(line)).toEqual(["IF ID EX MEM WB . . .", ". IF ID* ID* ID EX MEM WB"]);
  });
  it("shows a load-use stall with forwarding", () => {
    const d = buildDiagram(states(cfg("lw x1, 0(x0)\nadd x2, x1, x1")));
    expect(d.rows.map(line)).toEqual(["IF ID EX MEM WB . .", ". IF ID* ID EX MEM WB"]);
  });
  it("marks wrong-path instructions as squashed after a taken branch", () => {
    const d = buildDiagram(states(cfg("addi x1, x0, 1\nbne x1, x0, end\naddi x2, x0, 9\naddi x3, x0, 9\nend: addi x4, x0, 4")));
    expect(d.rows.filter((r) => r.squashed).map((r) => r.text)).toEqual(["addi x2, x0, 9", "addi x3, x0, 9"]);
    expect(d.rows.filter((r) => !r.squashed)).toHaveLength(3);
  });
  it("never marks an instruction squashed while it is still in the pipe", () => {
    const all = states(cfg("addi x1, x0, 1\nbne x1, x0, end\naddi x2, x0, 9\naddi x3, x0, 9\nend: addi x4, x0, 4"));
    for (let n = 2; n < all.length; n++) {
      const d = buildDiagram(all.slice(0, n));
      const inPipe = new Set(all[n - 1].stages!.flatMap((v) => (v.kind === "inst" ? [v.inst.seq] : [])));
      for (const r of d.rows) if (inPipe.has(r.seq)) expect(r.squashed).toBe(false);
    }
  });
  it("shows a predicted-taken loop iteration without a gap", () => {
    const d = buildDiagram(states(cfg("li x1, 0\nli x2, 4\nl: addi x1, x1, 1\nbne x1, x2, l\nnop", { branch: "2-bit" })), 40);
    expect(d.rows.some((r) => r.squashed)).toBe(true);
    expect(d.rows.filter((r) => !r.squashed).length).toBeGreaterThan(8);
  });
  it("windows long runs to the last cycles and rows", () => {
    const d = buildDiagram(states(cfg(PIPELINE_SAMPLE)), 10, 6);
    expect(d.lastCycle - d.firstCycle + 1).toBeLessThanOrEqual(10);
    expect(d.rows.length).toBeLessThanOrEqual(6);
    for (const r of d.rows) expect(r.cells).toHaveLength(d.lastCycle - d.firstCycle + 1);
  });
  it("is empty before the first step", () => {
    expect(buildDiagram(states(cfg("nop"), 0)).rows).toEqual([]);
  });
});

describe("pipeline lab sample", () => {
  it("assembles and computes the expected result", () => {
    const all = states(PIPELINE_DEFAULT, 200);
    const s = all[all.length - 1];
    expect(s.error).toBeNull();
    expect([s.regs[1], s.regs[2], s.regs[3], s.mem[0], s.mem[1]]).toEqual([0, 4, 8, 4, 8]);
    expect(s.stats.stalls).toBeGreaterThan(0);
    expect(s.stats.mispredicts).toBeGreaterThan(0);
  });
});
