import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";
import { WAVE2 } from "./catalog-wave2";
import { CHECKERS, FAULT_IDS } from "./checkers";
import { evaluate } from "./index";

const ev = (id: string, fault: string) => evaluate(CATALOG.find((c) => c.id === id)!, { fault }, CHECKERS);

describe("wave 2: find the bug", () => {
  it("is part of the catalog", () => {
    for (const c of WAVE2) expect(CATALOG).toContain(c);
  });

  for (const c of WAVE2) {
    const ref = (c.reference as { fault: string }).fault;
    it(`${c.id}: exactly one fault explains every case`, () => {
      const passing = FAULT_IDS.filter((f) => ev(c.id, f).passed);
      expect(passing).toEqual([ref]);
    });
    it(`${c.id}: the shown run differs from a healthy CPU`, () => {
      expect(ev(c.id, "none").cases[0].passed).toBe(false);
    });
    it(`${c.id}: has a hidden case and at most four sentences of solution`, () => {
      expect(c.cases.some((k) => k.visibility === "hidden")).toBe(true);
      expect(c.solution.split(/(?<=[.!?])\s+/).length).toBeLessThanOrEqual(4);
    });
  }

  // A plausible wrong answer must pass the shown run and fail only on a hidden case.
  const lookalike: Record<string, string> = {
    "find-bug-regwrite": "alusrc-stuck-low",
    "find-bug-memwrite": "memtoreg-stuck-low",
  };
  for (const [id, wrong] of Object.entries(lookalike)) {
    it(`${id}: "${wrong}" looks right on the shown run and fails on the hidden one`, () => {
      const v = ev(id, wrong);
      expect(v.publicPassed).toBe(v.publicTotal);
      expect(v.hiddenPassed).toBeLessThan(v.hiddenTotal);
      expect(v.passed).toBe(false);
    });
  }
});