import { describe, expect, it } from "vitest";
import { CATALOG } from "../challenges/catalog";
import { LESSONS } from "../lessons";
import { emptyData, type AttemptInput, type ProgressData } from "../progress";
import {
  CONCEPTS, computeMastery, nextAction, passQuality, recommend, reviewList, taggedChallenges, thinConcepts, validateGraph, type Concept,
} from "./index";

// ---- the graph ---------------------------------------------------------------------------------------------
describe("concept graph", () => {
  it("has no validation errors against the challenge catalog and the lessons", () => {
    expect(validateGraph(CONCEPTS, CATALOG, LESSONS)).toEqual([]);
  });
  it("matches the table in docs/CURRICULUM_AND_PROGRESS.md", () => {
    expect(Object.fromEntries(CONCEPTS.map((c) => [c.id, c.needs]))).toEqual({
      "binary-representation": [],
      "twos-complement": ["binary-representation"],
      registers: ["binary-representation"],
      alu: ["twos-complement", "registers"],
      "memory-access": ["alu", "registers"],
      branches: ["alu", "registers"],
      "control-signals": ["memory-access", "branches"],
      debugging: ["control-signals"],
      locality: ["memory-access"],
      "cache-mapping": ["locality", "binary-representation"],
      associativity: ["cache-mapping"],
      replacement: ["associativity"],
      "miss-types": ["associativity"],
      "write-policy": ["cache-mapping"],
      amat: ["miss-types", "locality"],
      pipelining: ["control-signals"],
      "data-hazards": ["pipelining", "registers"],
      forwarding: ["data-hazards"],
      "control-hazards": ["pipelining", "branches"],
      "branch-prediction": ["control-hazards"],
      pointers: ["memory-access"],
      heap: ["pointers"],
      "arrays-bounds": ["pointers"],
      "linked-lists": ["heap"],
    });
  });
  it("lists every concept after everything it needs", () => {
    const seen = new Set<string>();
    for (const c of CONCEPTS) { for (const n of c.needs) expect(seen.has(n), `${c.id} needs ${n}`).toBe(true); seen.add(c.id); }
  });
  it("every challenge tag is a concept, and every concept has a challenge", () => {
    const ids = new Set(CONCEPTS.map((c) => c.id));
    for (const ch of CATALOG) for (const t of ch.concepts) expect(ids.has(t), `${ch.id}: ${t}`).toBe(true);
    for (const c of CONCEPTS) expect(taggedChallenges(CATALOG, c.id).length, c.id).toBeGreaterThan(0);
  });
  // These six have one challenge each today, so a single pass masters them. When a second challenge is written for
  // one of them, remove it from this list: it will then need two passes like every other concept.
  it("names the concepts that have only one challenge", () => {
    expect(thinConcepts(CONCEPTS, CATALOG)).toEqual(["locality", "replacement", "write-policy", "amat", "pipelining", "branch-prediction"]);
  });
});

describe("validateGraph", () => {
  const a: Concept = { id: "a", title: "A", needs: [] };
  const b: Concept = { id: "b", title: "B", needs: ["a"] };
  const ch = (id: string, concepts: string[]) => ({ ...CATALOG[0], id, concepts });
  const cat = [ch("c1", ["a"]), ch("c2", ["b"])];
  it("accepts a small valid graph", () => expect(validateGraph([a, b], cat, [])).toEqual([]));
  it("rejects a cycle, an unknown or self prerequisite, and a duplicate id", () => {
    expect(validateGraph([{ ...a, needs: ["b"] }, b], cat, []).join()).toMatch(/prerequisite cycle: .*a.*b/);
    expect(validateGraph([a, { ...b, needs: ["zzz"] }], cat, []).join()).toMatch(/unknown concept "zzz"/);
    expect(validateGraph([a, { ...b, needs: ["b"] }], cat, []).join()).toMatch(/needs itself/);
    expect(validateGraph([a, a], cat, []).join()).toMatch(/duplicate concept id/);
    expect(validateGraph([a, { ...b, needs: ["a", "a"] }], cat, []).join()).toMatch(/twice/);
  });
  it("rejects an unknown challenge tag, an unknown lesson concept, and a concept with no challenge", () => {
    expect(validateGraph([a, b], [...cat, ch("c3", ["nope"])], []).join()).toMatch(/c3: concept tag "nope"/);
    expect(validateGraph([a, b], cat, [{ ...LESSONS[0], concepts: ["nope"] }]).join()).toMatch(/concept "nope" is not in the concept graph/);
    expect(validateGraph([a, b], [ch("c1", ["a"])], []).join()).toMatch(/b: no challenge is tagged/);
  });
});

// ---- mastery -----------------------------------------------------------------------------------------------
type Attempts = Record<string, boolean[]>; // challenge id -> pass/fail of each attempt, in order
function dataFor(attempts: Attempts): ProgressData {
  const d = emptyData();
  let at = 1000;
  for (const [challengeId, results] of Object.entries(attempts)) {
    for (const passed of results) {
      const a: AttemptInput = { challengeId, passed, publicPassed: 0, publicTotal: 1, hiddenPassed: 0, hiddenTotal: 0, hintsUsed: 0, submission: null };
      d.attempts.push({ ...a, at: at++ });
    }
  }
  return d;
}
const mastery = (attempts: Attempts) => computeMastery(CONCEPTS, CATALOG, dataFor(attempts));
const first = [true]; // passed on the first attempt

describe("pass quality", () => {
  it("first attempt is strong, second is ok, three or more is weak", () => {
    expect([1, 2, 3, 7].map(passQuality)).toEqual(["strong", "ok", "weak", "weak"]);
  });
});

describe("mastery", () => {
  it("a new learner has mastered nothing, and only the root concept is ready", () => {
    const m = mastery({});
    expect(Object.values(m).every((c) => c.status === "new" && c.passes === 0 && !c.review)).toBe(true);
    expect(CONCEPTS.filter((c) => m[c.id].ready).map((c) => c.id)).toEqual(["binary-representation"]);
    expect(recommend(CONCEPTS, m)).toEqual(["binary-representation"]);
  });
  it("failed attempts never count", () => {
    const m = mastery({ "predict-twos-complement": [false, false, false], "cache-predict-hits": [false] });
    expect(m["twos-complement"]).toMatchObject({ status: "new", passes: 0 });
  });
  it("one pass of two is learning, two passes is mastered", () => {
    expect(mastery({ "predict-twos-complement": first })["twos-complement"]).toMatchObject({ status: "learning", passes: 1, required: 2 });
    expect(mastery({ "predict-twos-complement": first, "predict-signed-vs-unsigned": first })["twos-complement"]).toMatchObject({ status: "mastered", passes: 2 });
  });
  it("passing a challenge counts for every concept it is tagged with", () => {
    const m = mastery({ "predict-twos-complement": first });
    expect(m["binary-representation"].passes).toBe(1);
    expect(m["twos-complement"].passes).toBe(1);
  });
  it("the predict rule: two non-predict passes do not master a concept that also has predict challenges", () => {
    const configureOnly = mastery({ "cache-fit-two-blocks": first, "cache-stride-array": first });
    expect(configureOnly["cache-mapping"]).toMatchObject({ status: "learning", passes: 2, needsPredict: true });
    const withPredict = mastery({ "cache-fit-two-blocks": first, "cache-predict-hits": first });
    expect(withPredict["cache-mapping"]).toMatchObject({ status: "mastered", needsPredict: false });
  });
  it("a concept with a single challenge is mastered by passing it", () => {
    expect(mastery({ "cache-stride-array": first }).locality).toMatchObject({ status: "mastered", required: 1, passes: 1 });
    expect(mastery({ "cache-write-policy": first })["write-policy"].status).toBe("mastered");
  });
  it("weak passes count but mark the concept for review", () => {
    const m = mastery({ "predict-twos-complement": [false, false, true], "predict-signed-vs-unsigned": first });
    expect(m["twos-complement"]).toMatchObject({ status: "mastered", review: true, weakChallenges: ["predict-twos-complement"] });
    expect(reviewList(CONCEPTS, m)).toContain("twos-complement");
  });
  it("no review flag when strong passes are enough to master the concept", () => {
    const m = mastery({ "predict-sum-loop": first, "predict-x0": first, "predict-array-fill": [false, false, true] });
    // registers: sum-loop and x0 are enough. A weak pass on another challenge does not matter once mastered.
    expect(m.registers).toMatchObject({ status: "mastered" });
    expect(m.branches.review).toBe(true); // branches is not mastered and its only passes include the weak one
  });
  it("a second-attempt pass is ok: counts, no review", () => {
    const m = mastery({ "predict-twos-complement": [false, true], "predict-signed-vs-unsigned": first });
    expect(m["twos-complement"]).toMatchObject({ status: "mastered", review: false });
  });
  it("prerequisites decide readiness but never block anything from being passed", () => {
    const m = mastery({ "cache-address-split": first, "cache-predict-hits": first });
    expect(m["cache-mapping"].status).toBe("mastered");
    expect(m["cache-mapping"]).toMatchObject({ ready: false, blockedBy: ["locality", "binary-representation"] });
    expect(m["binary-representation"]).toMatchObject({ status: "learning", passes: 1 });
  });
  it("readiness follows mastery of every prerequisite", () => {
    const one = mastery({ "predict-twos-complement": first });
    expect(one["binary-representation"].status).toBe("learning");
    expect(one["twos-complement"].ready).toBe(false);
    const both = mastery({ "predict-twos-complement": first, "cache-address-split": first });
    expect(both["binary-representation"].status).toBe("mastered");
    expect(both["twos-complement"].ready).toBe(true);
    expect(both.registers.ready).toBe(true);
    expect(both.alu.ready).toBe(false);
  });
});

describe("recommendations", () => {
  it("suggests concepts under way before new ones, in graph order, and only ready concepts", () => {
    const m = mastery({ "predict-twos-complement": first, "cache-address-split": first });
    // binary-representation is mastered (two passes). twos-complement is learning, registers is new, both ready.
    expect(m["binary-representation"].status).toBe("mastered");
    expect(recommend(CONCEPTS, m)).toEqual(["twos-complement", "registers"]);
  });
  it("suggests nothing when everything is mastered", () => {
    const all: Attempts = Object.fromEntries(CATALOG.map((c) => [c.id, first]));
    const m = mastery(all);
    expect(CONCEPTS.every((c) => m[c.id].status === "mastered")).toBe(true);
    expect(recommend(CONCEPTS, m)).toEqual([]);
    expect(reviewList(CONCEPTS, m)).toEqual([]);
  });
});

describe("what to open next", () => {
  const ctx = (passed: string[] = [], opened: string[] = []) => ({ passed: new Set(passed), lessonOpened: (id: string) => opened.includes(id) });
  it("an unopened lesson that teaches the concept comes first", () => {
    const a = nextAction(mastery({})["binary-representation"], CATALOG, LESSONS, ctx());
    expect(a).toMatchObject({ kind: "lesson", lessonId: "binary-twos-complement" });
  });
  it("after the lesson is opened, the next challenge not passed", () => {
    const a = nextAction(mastery({})["binary-representation"], CATALOG, LESSONS, ctx([], ["binary-twos-complement"]));
    expect(a).toMatchObject({ kind: "challenge", challengeId: "predict-twos-complement" });
  });
  it("a concept with no lesson goes straight to a challenge", () => {
    const withoutLesson = LESSONS.filter((l) => !l.concepts.includes("write-policy"));
    const a = nextAction(mastery({})["write-policy"], CATALOG, withoutLesson, ctx());
    expect(a).toMatchObject({ kind: "challenge", challengeId: "cache-write-policy" });
  });
  it("prefers a predict challenge while the mastery rule still needs one", () => {
    const m = mastery({ "cache-fit-two-blocks": first, "cache-stride-array": first });
    const a = nextAction(m["cache-mapping"], CATALOG, LESSONS, ctx(["cache-fit-two-blocks", "cache-stride-array"], ["cache-mapping", "memory-hierarchy-locality"]));
    expect(a).toMatchObject({ kind: "challenge" });
    expect(CATALOG.find((c) => c.id === (a as { challengeId: string }).challengeId)!.type).toMatch(/^predict-/);
  });
  it("when every challenge is passed it offers the lesson to review, or nothing if there is no lesson", () => {
    const all = CATALOG.map((c) => c.id);
    const m = computeMastery(CONCEPTS, CATALOG, dataFor(Object.fromEntries(all.map((id) => [id, first]))));
    const opened = LESSONS.map((l) => l.id);
    expect(nextAction(m.alu, CATALOG, LESSONS, ctx(all, opened))).toMatchObject({ kind: "lesson", lessonId: "alu-and-registers" });
    const withoutLesson = LESSONS.filter((l) => !l.concepts.includes("write-policy"));
    expect(nextAction(m["write-policy"], CATALOG, withoutLesson, ctx(all, opened))).toBeNull();
  });
});