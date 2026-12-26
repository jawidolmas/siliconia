import { describe, expect, it } from "vitest";
import { CATALOG } from "../challenges/catalog";
import { assemble } from "../labs/cpu/asm";
import { CONCEPTS, computeMastery } from "../concepts";
import { LESSONS } from "../lessons";
import { emptyData, type AppEvent, type Attempt, type ProgressData } from "../progress/types";
import { buildDailyPlan, checkExample, conceptMemory, DAY_MS, dayKey, dayStart, doneToday, dueConcepts, hasExample, hashSeed, INTERVAL_DAYS, int, isComplete, makeExample, mulberry32, STEP_IDS, STEP_MINUTES, stepsDone, TOTAL_MINUTES } from "./index";

const NO_EXAMPLE = ["control-signals", "debugging", "write-policy", "amat", "pointers", "heap", "arrays-bounds", "linked-lists"];
const T0 = new Date(2026, 11, 1, 10, 0, 0).getTime();

const attempt = (challengeId: string, at: number, passed: boolean): Attempt =>
  ({ challengeId, at, passed, publicPassed: passed ? 1 : 0, publicTotal: 1, hiddenPassed: 0, hiddenTotal: 0, hintsUsed: 0, submission: null });
const withData = (attempts: Attempt[] = [], events: AppEvent[] = []): ProgressData => ({ ...emptyData(), attempts, events });
const recall = (conceptId: string, correct: boolean, at: number, day = "x", due = true): AppEvent => ({ name: "recall_answered", at, props: { conceptId, correct, day, due } });
const mastery = (d: ProgressData) => computeMastery(CONCEPTS, CATALOG, d);
const memory = (id: string, d: ProgressData) => conceptMemory(CONCEPTS.find((c) => c.id === id)!, mastery(d)[id], CATALOG, d);

describe("seeded random numbers", () => {
  it("the same seed gives the same numbers, another seed gives others", () => {
    const a = mulberry32(7), b = mulberry32(7), c = mulberry32(8);
    const xs = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(xs);
    expect([c(), c(), c()]).not.toEqual(xs);
    for (const x of xs) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(1); }
  });
  it("int stays inside its bounds, both included", () => {
    const r = mulberry32(1);
    const seen = new Set(Array.from({ length: 300 }, () => int(r, 3, 6)));
    expect([...seen].sort()).toEqual([3, 4, 5, 6]);
  });
  it("hashSeed is stable and separates strings", () => {
    expect(hashSeed("2026-12-09:alu")).toBe(hashSeed("2026-12-09:alu"));
    expect(hashSeed("2026-12-09:alu")).not.toBe(hashSeed("2026-12-10:alu"));
  });
});

describe("fresh examples come from the engines", () => {
  it("every concept has a generator except the ones named here", () => {
    expect(CONCEPTS.filter((c) => !hasExample(c.id)).map((c) => c.id)).toEqual(NO_EXAMPLE);
    for (const id of NO_EXAMPLE) expect(makeExample(id, 1)).toBeNull();
  });
  it("every generator works for many seeds, assembles and answers every ask", () => {
    for (const c of CONCEPTS.filter((x) => hasExample(x.id))) {
      for (let seed = 0; seed < 40; seed++) {
        const ex = makeExample(c.id, seed);
        expect(ex, `${c.id} seed ${seed}`).not.toBeNull();
        if (ex!.generator.startsWith("cpu") || ex!.generator.startsWith("pipe")) expect(() => assemble(ex!.code)).not.toThrow();
        for (const a of ex!.asks) expect(Number.isInteger(ex!.answer[a.key]), `${ex!.generator} ${a.key}`).toBe(true);
        expect(ex!.conceptId).toBe(c.id);
      }
    }
  });
  it("is the same for the same seed and varies across seeds", () => {
    expect(makeExample("alu", "2026-12-09:alu")).toEqual(makeExample("alu", "2026-12-09:alu"));
    const codes = new Set(Array.from({ length: 30 }, (_, i) => makeExample("alu", i)!.code));
    expect(codes.size).toBeGreaterThan(10);
  });
  it("cpu loop: x1 is passes times step, x2 ends at 0", () => {
    for (let s = 0; s < 30; s++) {
      const ex = makeExample("branches", s)!;
      const n = Number(/li x2, (\d+)/.exec(ex.code)![1]), step = Number(/addi x1, x1, (\d+)/.exec(ex.code)![1]);
      expect(ex.answer).toEqual({ x1: n * step, x2: 0 });
    }
  });
  it("cpu memory: the two loaded values swap places and add up", () => {
    for (let s = 0; s < 30; s++) {
      const ex = makeExample("memory-access", s)!;
      const [v1, v2] = [...ex.code.matchAll(/li x[12], (\d+)/g)].map((m) => Number(m[1]));
      expect(ex.answer).toEqual({ x3: v2, x4: v1, x5: v1 + v2 });
    }
  });
  it("cache: hits and misses add up to every read, and the first pass always misses", () => {
    for (let s = 0; s < 30; s++) {
      const ex = makeExample("locality", s)!;
      const reads = ex.code.split("\n").length;
      expect(ex.answer.hits + ex.answer.misses).toBe(reads);
      expect(ex.answer.misses).toBeGreaterThanOrEqual(1);
    }
  });
  it("pipeline stalls match the rules of the model", () => {
    for (let s = 0; s < 60; s++) {
      const ex = makeExample("data-hazards", s)!;
      const k = ex.code.split("\n").filter((l) => l.startsWith("add ")).length;
      const load = ex.code.includes("lw"), on = ex.setup.includes("forwarding on");
      const expected = on ? (load ? 1 : 0) : 2 * k + (load ? 2 : 0);
      expect(ex.answer.stalls, ex.code).toBe(expected);
      const instrs = ex.code.split("\n").length;
      expect(ex.answer.cycles).toBe(instrs + 4 + expected);
    }
  });
  it("pipeline branches: predict not taken is wrong on every taken pass, and cycles add up", () => {
    let seenNotTaken = 0;
    for (let s = 0; s < 60; s++) {
      const ex = makeExample("control-hazards", s)!;
      const n = Number(/li\s+x2, (\d+)/.exec(ex.code)![1]);
      if (ex.setup.includes("predict not taken")) { seenNotTaken++; expect(ex.answer.mispredicts).toBe(n - 1); expect(ex.answer.cycles).toBe(2 + n * 2 + 2 + 4 + 2 * (n - 1)); }
      else expect(ex.answer.mispredicts).toBeLessThanOrEqual(n - 1);
    }
    expect(seenNotTaken).toBeGreaterThan(5);
  });
});

describe("checkExample", () => {
  const ex = makeExample("alu", 3)!;
  const right = Object.fromEntries(ex.asks.map((a) => [a.key, String(ex.answer[a.key])]));
  it("accepts the engine's answer, in decimal or hex", () => {
    expect(checkExample(ex, right)).toEqual({ correct: true, wrong: [] });
    const hex = Object.fromEntries(ex.asks.map((a) => [a.key, "0x" + (ex.answer[a.key] >>> 0).toString(16)]));
    expect(checkExample(ex, hex).correct).toBe(true);
  });
  it("names the wrong items", () => {
    const wrong = { ...right, [ex.asks[1].key]: String(ex.answer[ex.asks[1].key] + 1) };
    expect(checkExample(ex, wrong)).toEqual({ correct: false, wrong: [ex.asks[1].key] });
  });
  it("an empty or unreadable field is an error, not a wrong answer", () => {
    expect(checkExample(ex, { ...right, [ex.asks[0].key]: "  " }).error).toBe(`Fill in ${ex.asks[0].label}.`);
    expect(checkExample(ex, { ...right, [ex.asks[0].key]: "abc" }).error).toMatch(/whole number/);
  });
});

describe("spaced revision", () => {
  const first = CATALOG.find((c) => c.concepts.includes("binary-representation"))!.id;
  const strong = () => withData([attempt(first, T0, true)]);

  it("a concept never passed has no memory and is never due", () => {
    expect(memory("binary-representation", withData())).toBeNull();
    expect(dueConcepts(CONCEPTS, mastery(withData()), CATALOG, withData(), T0 + 400 * DAY_MS)).toEqual([]);
  });
  it("a strong first pass is due after the second interval, a weak one after the first", () => {
    const m = memory("binary-representation", strong())!;
    expect([m.stage, m.dueAt]).toEqual([1, T0 + INTERVAL_DAYS[1] * DAY_MS]);
    const weakData = withData([attempt(first, T0 - 2, false), attempt(first, T0 - 1, false), attempt(first, T0, true)]);
    expect(mastery(weakData)["binary-representation"].review).toBe(true);
    const w = memory("binary-representation", weakData)!;
    expect([w.stage, w.dueAt]).toEqual([0, T0 - 2 + 0 + INTERVAL_DAYS[0] * DAY_MS].map((x, i) => (i === 1 ? T0 + DAY_MS : x)));
  });
  it("correct recalls move to longer intervals and stop at the longest", () => {
    let d = strong();
    let t = T0;
    const stages: number[] = [];
    for (let i = 0; i < 6; i++) {
      t += 5 * DAY_MS;
      d = { ...d, events: [...d.events, recall("binary-representation", true, t)] };
      stages.push(memory("binary-representation", d)!.stage);
    }
    expect(stages).toEqual([2, 3, 4, 4, 4, 4]);
    expect(memory("binary-representation", d)!.dueAt).toBe(t + 30 * DAY_MS);
  });
  it("a wrong recall starts again at the shortest interval", () => {
    const d = { ...strong(), events: [recall("binary-representation", true, T0 + DAY_MS), recall("binary-representation", false, T0 + 5 * DAY_MS)] };
    const m = memory("binary-representation", d)!;
    expect([m.stage, m.dueAt]).toEqual([0, T0 + 6 * DAY_MS]);
  });
  it("ignores recalls for other concepts and recalls older than the first pass", () => {
    const d = { ...strong(), events: [recall("alu", true, T0 + 1), recall("binary-representation", true, T0 - 5)] };
    expect(memory("binary-representation", d)!.stage).toBe(1);
  });
  it("lists due concepts, the most overdue first, and nothing before the due time", () => {
    const second = CATALOG.find((c) => c.concepts.includes("registers") && !c.concepts.includes("binary-representation"))!.id;
    const d = withData([attempt(first, T0, true), attempt(second, T0 + DAY_MS, true)]);
    const ids = (now: number) => dueConcepts(CONCEPTS, mastery(d), CATALOG, d, now).map((m) => m.conceptId);
    expect(ids(T0 + 2 * DAY_MS)).toEqual([]);
    const late = ids(T0 + 4 * DAY_MS);
    expect(late.indexOf("binary-representation")).toBeLessThan(late.indexOf("registers"));
  });
});

describe("daily plan", () => {
  const input = (data: ProgressData, now = T0 + 20 * DAY_MS) => {
    const d = new Date(now);
    return { day: dayKey(d), dayStartMs: dayStart(d), now, concepts: CONCEPTS, catalog: CATALOG, lessons: LESSONS, data };
  };
  it("has the five steps and the minutes of the roadmap", () => {
    expect(STEP_IDS).toEqual(["recall", "discover", "experiment", "challenge", "explain"]);
    expect(STEP_IDS.reduce((n, s) => n + STEP_MINUTES[s], 0)).toBe(TOTAL_MINUTES);
    expect(TOTAL_MINUTES).toBe(19);
  });
  it("for a new learner: no recall yet, the first lesson, its lab, a challenge and an explanation", () => {
    const p = buildDailyPlan(input(withData()));
    expect(p.focus).toBe("binary-representation");
    expect(p.recall).toBeNull();
    expect(p.discover).toMatchObject({ lessonId: "binary-twos-complement", revisit: false });
    expect(p.experiment).toMatchObject({ lab: "cpu" });
    expect(CATALOG.find((c) => c.id === p.challenge!.challengeId)!.concepts).toContain("binary-representation");
    expect(p.explain!.conceptId).toBe("binary-representation");
    expect(p.explain!.model.length).toBeGreaterThan(20);
    expect(STEP_IDS.some((s) => p.done[s])).toBe(false);
    expect(isComplete(p)).toBe(false);
  });
  it("is the same all day and changes with the day", () => {
    const d = withData([attempt(CATALOG[0].id, T0, true)]);
    expect(buildDailyPlan(input(d))).toEqual(buildDailyPlan(input(d)));
    const a = buildDailyPlan(input(d, T0 + 20 * DAY_MS)).recall!, b = buildDailyPlan(input(d, T0 + 21 * DAY_MS)).recall!;
    expect(a.example.code === b.example.code && a.conceptId === b.conceptId).toBe(false);
  });
  it("recalls a concept that is due, with a fresh example, marked as due", () => {
    const d = withData([attempt(CATALOG.find((c) => c.concepts.includes("binary-representation"))!.id, T0, true)]);
    const p = buildDailyPlan(input(d));
    expect(p.recall).toMatchObject({ conceptId: "binary-representation", due: true });
    expect(p.recall!.example.asks.length).toBeGreaterThan(0);
  });
  it("offers extra practice when nothing is due", () => {
    const d = withData([attempt(CATALOG.find((c) => c.concepts.includes("binary-representation"))!.id, T0, true)]);
    const p = buildDailyPlan(input(d, T0 + 2 * 3_600_000));
    expect(p.recall).not.toBeNull();
    expect(p.recall!.due).toBe(false);
  });
  it("keeps the same recall example after the learner has answered it", () => {
    const base = withData([attempt(CATALOG.find((c) => c.concepts.includes("binary-representation"))!.id, T0, true)]);
    const before = buildDailyPlan(input(base));
    const now = T0 + 20 * DAY_MS;
    const answered = { ...base, events: [recall(before.recall!.conceptId, true, now + 1000, before.day, true)] };
    const after = buildDailyPlan(input(answered, now + 2000));
    expect(after.recall!.conceptId).toBe(before.recall!.conceptId);
    expect(after.recall!.example).toEqual(before.recall!.example);
    expect(after.done.recall).toBe(true);
  });
  it("moves on to the pipeline lesson and its lab once every earlier lab is mastered", () => {
    const ids = CATALOG.filter((c) => c.lab !== "pipeline").map((c) => c.id);
    const d = withData(ids.map((id, i) => attempt(id, T0 + i, true)));
    const p = buildDailyPlan(input(d, T0 + 1000));
    expect(p.focus).toBe("pipelining");
    expect(p.discover).toMatchObject({ lessonId: "pipelining-and-data-hazards" });
    expect(p.experiment!.lab).toBe("pipeline");
    expect(CATALOG.find((c) => c.id === p.challenge!.challengeId)!.concepts).toContain("pipelining");
  });
  it("reads today's progress from events and attempts, and is complete when every available step is done", () => {
    const now = T0 + 20 * DAY_MS, day = dayKey(new Date(now)), start = dayStart(new Date(now));
    const events: AppEvent[] = [
      { name: "lesson_opened", at: now, props: { lessonId: "x" } },
      { name: "daily_step", at: now, props: { step: "experiment", day } },
      { name: "daily_step", at: now, props: { step: "explain", day: "1999-01-01" } },
    ];
    const d = withData([attempt(CATALOG[0].id, now, true)], events);
    expect(doneToday(d, day, start)).toEqual({ recall: false, discover: true, experiment: true, challenge: true, explain: false });
    const full = withData([attempt(CATALOG[0].id, now, true)], [...events, recall("binary-representation", true, now, day), { name: "daily_step", at: now, props: { step: "explain", day } }]);
    const p = buildDailyPlan(input(full, now + 1000));
    expect(stepsDone(p)).toBe(5);
    expect(isComplete(p)).toBe(true);
  });
  it("yesterday's work does not count for today", () => {
    const now = T0 + 20 * DAY_MS, start = dayStart(new Date(now));
    const d = withData([attempt(CATALOG[0].id, start - 1000, true)], [{ name: "lesson_opened", at: start - 1000 }]);
    expect(doneToday(d, dayKey(new Date(now)), start)).toEqual({ recall: false, discover: false, experiment: false, challenge: false, explain: false });
  });
  it("dayKey and dayStart use the local calendar day", () => {
    const d = new Date(2026, 0, 5, 23, 59, 59);
    expect(dayKey(d)).toBe("2026-01-05");
    expect(dayStart(d)).toBe(new Date(2026, 0, 5).getTime());
  });
});
