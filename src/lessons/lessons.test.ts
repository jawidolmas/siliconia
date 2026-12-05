import { describe, expect, it } from "vitest";
import { CATALOG } from "../challenges/catalog";
import { Runner } from "../engine/runner";
import { cpuEngine } from "../labs/cpu/engine";
import { cacheEngine, DEFAULT_CONFIG, type CacheConfig } from "../labs/cache/cacheEngine";
import {
  challengesPassed, isRevealed, lessonStatus, LESSONS, MAX_TEXT_WORDS, newLessonProgress, nextLessons, openLesson, revealPrediction, validateLesson, validateLessons,
  type Lesson,
} from "./index";

// ---- rule 8: the catalog validates -------------------------------------------------------------------------
describe("lesson catalog", () => {
  it("has no validation errors", () => {
    expect(validateLessons(LESSONS, CATALOG)).toEqual([]);
  });
  it("starts with lessons 1, 2, 7 and 8 of the curriculum", () => {
    expect(LESSONS.map((l) => l.id)).toEqual(["binary-twos-complement", "alu-and-registers", "memory-hierarchy-locality", "cache-mapping"]);
  });
  it("every lesson closes with the challenges the curriculum assigns", () => {
    const ids = Object.fromEntries(LESSONS.map((l) => [l.id, l.challenges]));
    expect(ids["binary-twos-complement"]).toEqual(["predict-twos-complement", "predict-signed-vs-unsigned"]);
    expect(ids["alu-and-registers"]).toEqual(["predict-sum-loop", "predict-shifts", "predict-x0"]);
    expect(ids["memory-hierarchy-locality"]).toEqual(["cache-predict-hits", "cache-stride-array"]);
    expect(ids["cache-mapping"]).toEqual(["cache-address-split", "cache-fit-two-blocks"]);
  });
  it("no text block is longer than the limit", () => {
    for (const l of LESSONS) for (const b of l.blocks) if (b.kind === "text") expect(b.body.trim().split(/\s+/).length, l.id).toBeLessThanOrEqual(MAX_TEXT_WORDS);
  });
  it("every lab block uses the same lab as at least one closing challenge", () => {
    for (const l of LESSONS) {
      const labs = new Set(l.challenges.map((id) => CATALOG.find((c) => c.id === id)!.lab));
      for (const b of l.blocks) if (b.kind === "lab") expect(labs.has(b.lab), l.id).toBe(true);
    }
  });
});

// ---- rule 7: no invented numbers. Every fact a lesson states is run through the real engines ----------------
const cpu = (source: string) => {
  const r = new Runner(cpuEngine, { source, fault: "none" });
  for (let i = 0; i < 600 && !r.getSnapshot().frame.halted; i++) r.step();
  return r.getSnapshot().frame.state.regs;
};
const cache = (source: string, over: Partial<CacheConfig>) => {
  const r = new Runner(cacheEngine, { ...DEFAULT_CONFIG, ...over, source });
  for (let i = 0; i < 600 && !r.getSnapshot().frame.halted; i++) r.step();
  return r.getSnapshot().frame.state;
};
const reads = (...a: number[]) => a.map((n) => `R 0x${n.toString(16).toUpperCase().padStart(4, "0")}`).join("\n");
const words = (n: number, step = 4) => Array.from({ length: n }, (_, i) => i * step);

describe("lesson 1: binary and two's complement", () => {
  it("8-bit worked example", () => {
    expect((~5 & 0xff).toString(2).padStart(8, "0")).toBe("11111010");
    expect(((~5 + 1) & 0xff).toString(2).padStart(8, "0")).toBe("11111011");
    expect((0b11111011 + 0b00000101) >> 8).toBe(1);
    expect((0b11111011 + 0b00000101) & 0xff).toBe(0);
  });
  it("32-bit ranges", () => {
    expect(2 ** 32 - 1).toBe(4294967295);
    expect(-(2 ** 31)).toBe(-2147483648);
    expect(2 ** 31 - 1).toBe(2147483647);
  });
  it("the lab program gives the answers the predictions state", () => {
    const x = cpu("li x1, -1\nli x2, 1\nslt x3, x1, x2\nsltu x4, x1, x2\naddi x5, x1, 1\nlui x6, 0x80000\naddi x7, x6, -1\naddi x8, x7, 1");
    expect((x[1] >>> 0).toString(16)).toBe("ffffffff");
    expect([x[3], x[4], x[5]]).toEqual([1, 0, 0]);
    expect([x[6], x[7], x[8]]).toEqual([-2147483648, 2147483647, -2147483648]);
    expect((x[7] >>> 0).toString(16)).toBe("7fffffff");
    expect((x[8] >>> 0).toString(16)).toBe("80000000");
  });
});

describe("lesson 2: the ALU and registers", () => {
  it("x0 stays zero", () => {
    const x = cpu("li x1, 9\naddi x0, x1, 4\nadd x2, x0, x1");
    expect([x[0], x[2]]).toEqual([0, 9]);
  });
  it("li is addi with x0", () => {
    expect(cpu("li x1, 5")[1]).toBe(cpu("addi x1, x0, 5")[1]);
  });
  it("shifts", () => {
    const x = cpu("li x1, 6\nslli x2, x1, 2\nsrai x3, x2, 1");
    expect([x[2], x[3]]).toEqual([24, 12]);
  });
  it("the loop", () => {
    const x = cpu("li x1, 0\nli x2, 3\nloop: add x1, x1, x2\naddi x2, x2, -1\nbne x2, x0, loop");
    expect([x[1], x[2]]).toEqual([6, 0]);
  });
  it("sra keeps the sign and srl does not", () => {
    const x = cpu("li x1, -16\nsrai x2, x1, 2\nsrli x3, x1, 28");
    expect(x[2]).toBeLessThan(0);
    expect(x[3]).toBeGreaterThan(0);
  });
});

describe("lesson 7: memory hierarchy and locality", () => {
  const arr = reads(...words(16));
  const misses = (block: number) => cache(arr, { size: 128, ways: 1, block, policy: "lru" }).misses;
  it("16 word reads cost 4 misses with 16-byte blocks, 8 with 8-byte blocks and 2 with 32-byte blocks", () => {
    expect([misses(16), misses(8), misses(32)]).toEqual([4, 8, 2]);
  });
  it("a 128-byte cache with 128-byte blocks has one line", () => {
    expect(cache(arr, { size: 128, ways: 1, block: 128 }).cfg).toMatchObject({ sets: 1, ways: 1 });
  });
});

describe("lesson 8: cache mapping", () => {
  const cfg: Partial<CacheConfig> = { size: 64, block: 16, ways: 1, policy: "lru" };
  it("field widths of the 64-byte, 16-byte-block, direct-mapped cache", () => {
    expect(cache("R 0x0000", cfg).cfg).toMatchObject({ offsetBits: 4, indexBits: 2, tagBits: 10, sets: 4 });
  });
  it("worked example 0x00D5", () => {
    expect(cache("R 0x00D5", cfg).last).toMatchObject({ tag: 3, index: 1, offset: 5 });
    expect(0x00d5.toString(2).padStart(16, "0")).toBe("0000000011010101");
  });
  it("predict 0x2B6C", () => {
    expect(cache("R 0x2B6C", cfg).last).toMatchObject({ tag: 0xad, index: 2, offset: 12 });
    expect(0x2b6c.toString(2).padStart(16, "0")).toBe("0010101101101100");
  });
  it("0x00 and 0x40 share index 0: no hits direct-mapped, two hits 2-way", () => {
    const t = reads(0x00, 0x40, 0x00, 0x40);
    expect(cache(t, cfg)).toMatchObject({ hits: 0, misses: 4 });
    expect(cache(t, { ...cfg, ways: 2 })).toMatchObject({ hits: 2, misses: 2 });
    expect(cache("R 0x0040", cfg).last).toMatchObject({ index: 0 });
  });
});

// ---- the validator rejects what the contract forbids -------------------------------------------------------
const good = LESSONS[0];
const ids = new Set(LESSONS.map((l) => l.id));
const errs = (l: Lesson) => validateLesson(l, CATALOG, ids);

describe("validateLesson", () => {
  it("accepts a real lesson", () => expect(errs(good)).toEqual([]));
  it("needs a kebab-case id, a title, a summary and 5 to 20 minutes", () => {
    expect(errs({ ...good, id: "Bad Id" }).join()).toMatch(/kebab-case/);
    expect(errs({ ...good, title: " " }).join()).toMatch(/title is empty/);
    expect(errs({ ...good, summary: "" }).join()).toMatch(/summary is empty/);
    expect(errs({ ...good, minutes: 4 }).join()).toMatch(/minutes/);
    expect(errs({ ...good, minutes: 21 }).join()).toMatch(/minutes/);
    expect(errs({ ...good, minutes: 7.5 }).join()).toMatch(/minutes/);
  });
  it("rule 1: needs closing challenges that exist, without repeats", () => {
    expect(errs({ ...good, challenges: [] }).join()).toMatch(/at least one closing challenge/);
    expect(errs({ ...good, challenges: ["no-such-challenge"] }).join()).toMatch(/does not exist/);
    expect(errs({ ...good, challenges: [good.challenges[0], good.challenges[0]] }).join()).toMatch(/twice/);
  });
  it("rule 2: needs a predict block and no lab before the first predict", () => {
    const noPredict = { ...good, blocks: good.blocks.filter((b) => b.kind !== "predict") };
    expect(errs(noPredict).join()).toMatch(/at least one predict block/);
    expect(errs(noPredict).join()).toMatch(/lab block must come after/);
    const labFirst = { ...good, blocks: [good.blocks.find((b) => b.kind === "lab")!, ...good.blocks.filter((b) => b.kind !== "lab")] };
    expect(errs(labFirst).join()).toMatch(/lab block must come after/);
  });
  it("rule 4: every concept must be covered by a closing challenge", () => {
    expect(errs({ ...good, concepts: [...good.concepts, "amat"] }).join()).toMatch(/concept "amat" is not covered/);
    expect(errs({ ...good, concepts: [] }).join()).toMatch(/at least one concept/);
  });
  it("rule 5: prerequisites must exist and not be the lesson itself", () => {
    expect(errs({ ...good, requires: ["nope"] }).join()).toMatch(/unknown lesson/);
    expect(errs({ ...good, requires: [good.id] }).join()).toMatch(/requires itself/);
  });
  it("rule 6: plain text only", () => {
    for (const body of ["<b>bold</b> text", "some **bold** text", "```\ncode\n```", "# A heading"]) {
      expect(errs({ ...good, blocks: [{ kind: "text", body }, ...good.blocks] }).join(), body).toMatch(/plain/);
    }
    expect(errs({ ...good, blocks: [{ kind: "text", body: "2 < 3 and x > 1 is fine." }, ...good.blocks] })).toEqual([]);
  });
  it("limits text blocks and rejects empty blocks and unknown labs", () => {
    expect(errs({ ...good, blocks: [{ kind: "text", body: "word ".repeat(MAX_TEXT_WORDS + 1) }, ...good.blocks] }).join()).toMatch(/words, the limit/);
    expect(errs({ ...good, blocks: [{ kind: "text", body: " " }, ...good.blocks] }).join()).toMatch(/text is empty/);
    expect(errs({ ...good, blocks: [{ kind: "code", body: "" }, ...good.blocks] }).join()).toMatch(/code is empty/);
    expect(errs({ ...good, blocks: [{ kind: "predict", question: "?", answer: "" }, ...good.blocks] }).join()).toMatch(/no answer/);
    expect(errs({ ...good, blocks: [...good.blocks.slice(0, 5), { kind: "lab", lab: "gpu" as never, task: "x" }] }).join()).toMatch(/unknown lab/);
    expect(errs({ ...good, blocks: [] }).join()).toMatch(/at least one block/);
  });
});

describe("validateLessons", () => {
  it("rejects a duplicate lesson id", () => {
    expect(validateLessons([good, good], CATALOG).join()).toMatch(/duplicate lesson id/);
  });
  it("rejects a challenge that closes two lessons", () => {
    const other = { ...LESSONS[1], challenges: [good.challenges[0], ...LESSONS[1].challenges.slice(1)] };
    expect(validateLessons([good, other], CATALOG).join()).toMatch(/already closes lesson/);
  });
  it("rejects a prerequisite cycle", () => {
    const a = { ...LESSONS[0], requires: ["alu-and-registers"] };
    const b = { ...LESSONS[1], requires: ["binary-twos-complement"] };
    expect(validateLessons([a, b], CATALOG).join()).toMatch(/prerequisite cycle: .*binary-twos-complement.*alu-and-registers/);
  });
  it("accepts a chain of prerequisites", () => {
    expect(validateLessons(LESSONS, CATALOG)).toEqual([]);
    expect(LESSONS[1].requires).toEqual(["binary-twos-complement"]);
  });
});

// ---- progress helpers --------------------------------------------------------------------------------------
describe("lesson progress", () => {
  const l = LESSONS[0];
  it("opening and revealing only add", () => {
    let p = newLessonProgress();
    p = revealPrediction(p, 5);
    p = revealPrediction(p, 3);
    p = revealPrediction(p, 5);
    expect(p).toEqual({ opened: true, predictionsRevealed: [3, 5] });
    expect(isRevealed(p, 3)).toBe(true);
    expect(isRevealed(p, 4)).toBe(false);
    expect(openLesson(p)).toBe(p);
    expect(openLesson(newLessonProgress())).toEqual({ opened: true, predictionsRevealed: [] });
  });
  it("a lesson is done only when every closing challenge is passed. Reading never counts", () => {
    const read = { opened: true, predictionsRevealed: [3, 4, 6] };
    expect(lessonStatus(l, newLessonProgress(), new Set())).toBe("new");
    expect(lessonStatus(l, read, new Set())).toBe("started");
    expect(lessonStatus(l, newLessonProgress(), new Set([l.challenges[0]]))).toBe("started");
    expect(lessonStatus(l, read, new Set([l.challenges[0]]))).toBe("started");
    expect(lessonStatus(l, newLessonProgress(), new Set(l.challenges))).toBe("done");
    expect(challengesPassed(l, new Set([l.challenges[0], "other"]))).toBe(1);
  });
  it("suggests lessons whose prerequisites are done, and never hides the rest", () => {
    const passed = new Set<string>();
    const status = (x: Lesson) => lessonStatus(x, newLessonProgress(), passed);
    expect(nextLessons(LESSONS, status).map((x) => x.id)).toEqual(["binary-twos-complement", "memory-hierarchy-locality"]);
    LESSONS[0].challenges.forEach((c) => passed.add(c));
    expect(nextLessons(LESSONS, status).map((x) => x.id)).toEqual(["alu-and-registers", "memory-hierarchy-locality"]);
  });
});
