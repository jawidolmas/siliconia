import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";
import { WAVE3 } from "./catalog-wave3";
import { CHECKERS } from "./checkers";
import { evaluate } from "./index";

const ev = (id: string, sub: unknown) => evaluate(CATALOG.find((c) => c.id === id)!, sub, CHECKERS);

describe("wave 3: configure the cache", () => {
  it("is part of the catalog and every reference passes", () => {
    for (const c of WAVE3) {
      expect(CATALOG).toContain(c);
      expect(evaluate(c, c.reference, CHECKERS).passed, c.id).toBe(true);
    }
  });
  it("every challenge has a hidden case and at most four sentences of solution", () => {
    for (const c of WAVE3) {
      expect(c.cases.some((k) => k.visibility === "hidden"), c.id).toBe(true);
      expect(c.solution.split(/(?<=[.!?])\s+/).length, c.id).toBeLessThanOrEqual(4);
    }
  });

  // A plausible wrong answer must pass the shown trace and fail only on a hidden one.
  const lookalike: [string, unknown][] = [
    ["cache-stride-array", { block: 128 }],
    ["cache-minimize-amat", { size: 128, ways: 2 }],
    ["cache-policy-lru-vs-fifo", { policy: "random" }],
    ["cache-write-policy", { write: "back", allocate: "no-write-allocate" }],
  ];
  for (const [id, wrong] of lookalike) {
    it(`${id}: ${JSON.stringify(wrong)} looks right on the shown trace and fails on the hidden one`, () => {
      const v = ev(id, wrong);
      expect(v.publicPassed).toBe(v.publicTotal);
      expect(v.hiddenPassed).toBeLessThan(v.hiddenTotal);
      expect(v.passed).toBe(false);
    });
  }

  // Answers that are right for the reason the challenge teaches must pass everything.
  const alsoCorrect: [string, unknown][] = [
    ["cache-stride-array", { block: 32 }],
    ["cache-stride-array", { block: 64 }],
    ["cache-minimize-amat", { size: 128, ways: 0 }],
    ["cache-kill-conflicts", { ways: 4 }],
    ["cache-kill-conflicts", { ways: 0 }],
  ];
  for (const [id, ok] of alsoCorrect) {
    it(`${id}: ${JSON.stringify(ok)} is also accepted`, () => expect(ev(id, ok).passed).toBe(true));
  }

  // The shown trace of each challenge needs real thought: the first, obvious setting must fail.
  const naive: [string, unknown][] = [
    ["cache-stride-array", { block: 4 }],
    ["cache-minimize-amat", { size: 64, ways: 4 }],
    ["cache-kill-conflicts", { ways: 1 }],
    ["cache-policy-lru-vs-fifo", { policy: "fifo" }],
    ["cache-write-policy", { write: "through", allocate: "write-allocate" }],
  ];
  for (const [id, wrong] of naive) {
    it(`${id}: ${JSON.stringify(wrong)} fails the shown trace`, () => expect(ev(id, wrong).cases[0].passed).toBe(false));
  }
});