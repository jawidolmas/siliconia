import { describe, expect, it } from "vitest";
import { WAVE4_PIPELINE } from "./catalog-wave4";
import { CHECKERS, PIPELINE_FAULT_IDS, simulatePipeline } from "./checkers";
import { evaluate } from "./runner";
import { validateCatalog } from "./validate";
import type { Challenge } from "./types";

const get = (id: string) => WAVE4_PIPELINE.find((c) => c.id === id)!;
const verdict = (id: string, sub: unknown) => evaluate(get(id), sub, CHECKERS);

describe("wave 4: pipeline challenges", () => {
  it("every challenge validates and its reference passes", () => {
    expect(validateCatalog(WAVE4_PIPELINE, CHECKERS)).toEqual([]);
  });
  it("all use the pipeline lab and known concepts", () => {
    for (const c of WAVE4_PIPELINE) expect(c.lab).toBe("pipeline");
  });

  describe("predict-pipeline", () => {
    it("rejects a wrong stall count and names the item without revealing the answer", () => {
      const v = verdict("predict-pipeline-dependency-chain", { counts: { stalls: 3, cycles: 14 } });
      expect(v.passed).toBe(false);
      const d = v.cases[0].detail!;
      expect(d.note).toBe("Wrong: stalls.");
      expect(JSON.stringify(d)).not.toMatch(/"expected"|"trace"/);
    });
    it("rejects the common mistake of one stall for a load-use pair with the wrong total", () => {
      expect(verdict("predict-pipeline-load-use", { counts: { stalls: 1, cycles: 9 } }).passed).toBe(false);
      expect(verdict("predict-pipeline-load-use", { counts: { stalls: 0, cycles: 9 } }).passed).toBe(false);
    });
    it("requires every asked item and accepts hex", () => {
      expect(verdict("predict-pipeline-branch-flush", { counts: { mispredicts: 2 } }).cases[0].detail?.note).toMatch(/Missing squashed/);
      expect(verdict("predict-pipeline-branch-flush", { counts: { mispredicts: "0x2", squashed: 4, cycles: "19" } }).passed).toBe(true);
    });
    it("pins the numbers to the engine", () => {
      const run = (src: string, forwarding: boolean) => simulatePipeline({ source: src, forwarding, branch: "not-taken", hazardDetection: true }).state;
      const chain = run((get("predict-pipeline-dependency-chain").cases[0].input as { program: string }).program, false);
      expect([chain.stats.stalls, chain.cycle]).toEqual([6, 14]);
      const lu = run((get("predict-pipeline-load-use").cases[0].input as { program: string }).program, true);
      expect([lu.stats.stalls, lu.cycle]).toEqual([1, 10]);
      const fl = run((get("predict-pipeline-branch-flush").cases[0].input as { program: string }).program, true);
      expect([fl.stats.mispredicts, fl.stats.flushed, fl.cycle]).toEqual([2, 4, 19]);
    });
  });

  describe("configure-pipeline: pick the branch policy", () => {
    const passes = (branch: string) => verdict("pipeline-pick-branch-policy", { branch }).passed;
    it("exactly one policy meets every budget: the 2-bit predictor", () => {
      expect(["stall", "not-taken", "1-bit", "2-bit"].filter(passes)).toEqual(["2-bit"]);
    });
    it("the hidden case separates 1-bit from 2-bit", () => {
      const v = verdict("pipeline-pick-branch-policy", { branch: "1-bit" });
      expect(v.cases.map((c) => c.passed)).toEqual([true, false]);
    });
    it("hidden cases reveal pass or fail only", () => {
      const v = verdict("pipeline-pick-branch-policy", { branch: "1-bit" });
      expect(v.cases[1].detail).toBeUndefined();
    });
    it("a failed public case shows the setup, the goal and a trace", () => {
      const d = verdict("pipeline-pick-branch-policy", { branch: "stall" }).cases[0].detail!;
      expect(d.expected).toMatch(/cycles at most 40/);
      expect(d.actual).toMatch(/forwarding, stall: .*cycles 57/);
      expect(d.trace!.length).toBeGreaterThan(0);
    });
    it("rejects an unknown policy without counting an attempt", () => {
      const v = verdict("pipeline-pick-branch-policy", { branch: "magic" });
      expect(v.error).toMatch(/Branches must be one of/);
      expect(v.cases).toEqual([]);
    });
    it("fixed settings cannot be overridden", () => {
      expect(verdict("pipeline-pick-branch-policy", { branch: "2-bit", forwarding: "off" }).passed).toBe(true);
    });
    it("asks for a missing free setting", () => {
      expect(verdict("pipeline-pick-branch-policy", {}).cases[0].detail?.note).toMatch(/Choose branch/);
    });
  });

  describe("find-bug-pipeline", () => {
    const passes = (fault: string) => verdict("find-bug-pipeline-forwarding", { fault }).passed;
    it("exactly one fault explains the observation", () => {
      expect(PIPELINE_FAULT_IDS.filter(passes)).toEqual(["no-forward-memwb"]);
    });
    it("the nearby wrong answers fail", () => {
      expect(passes("no-forward-exmem")).toBe(false);
      expect(passes("none")).toBe(false);
    });
    it("hidden case reveals pass or fail only", () => {
      expect(verdict("find-bug-pipeline-forwarding", { fault: "no-forward-exmem" }).cases[1].detail).toBeUndefined();
    });
    it("rejects an unknown fault", () => {
      expect(verdict("find-bug-pipeline-forwarding", { fault: "nope" }).error).toMatch(/Choose one fault/);
    });
    it("the observation is what the engine produces, not hand-typed", () => {
      const c = get("find-bug-pipeline-forwarding") as Challenge<{ observed: { regs: Record<string, number> } }>;
      expect(c.cases[0].input.observed.regs).toEqual({ "3": 7, "4": 2 });
    });
  });
});
