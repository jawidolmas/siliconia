import { describe, expect, it } from "vitest";
import { CATALOG } from "../challenges/catalog";
import { CHECKERS } from "../challenges/checkers";
import { evaluate } from "../challenges/runner";
import { emptyData, type AppEvent, type Attempt, type ProgressData } from "../progress/types";
import { buildMissionPlan, daysLeftInWeek, fixBrokenPipeline, MISSIONS, pickMission, weekIndex, weekKey, weekStart, type Mission } from "./index";

const LABS = ["cpu", "cache", "ram", "pipeline"];
// 2026-12-09 is a Wednesday. Its week runs from Monday 2026-12-07 to Sunday 2026-12-13.
const WED = new Date(2026, 11, 9, 10, 0, 0);
const MON = new Date(2026, 11, 7, 0, 0, 0);
const SUN = new Date(2026, 11, 13, 23, 59, 0);
const LAST_WEEK = new Date(2026, 11, 3, 10, 0, 0).getTime();

const attempt = (challengeId: string, at: number, passed: boolean): Attempt =>
  ({ challengeId, at, passed, publicPassed: passed ? 1 : 0, publicTotal: 1, hiddenPassed: 0, hiddenTotal: 0, hintsUsed: 0, submission: null });
const data = (attempts: Attempt[] = [], events: AppEvent[] = []): ProgressData => ({ ...emptyData(), attempts, events });
const visit = (step: string, week = "2026-12-07", mission = "fix-a-broken-pipeline"): AppEvent => ({ name: "mission_step", at: WED.getTime(), props: { mission, week, step } });
const plan = (d: ProgressData, now = WED, missions: Mission[] = MISSIONS) => buildMissionPlan({ now, missions, catalog: CATALOG, data: d });
const byId = (p: ReturnType<typeof plan>, id: string) => p.steps.find((s) => s.id === id)!;

describe("weeks", () => {
  it("a week runs Monday to Sunday and is named by its Monday", () => {
    expect(weekKey(WED)).toBe("2026-12-07");
    expect(weekKey(MON)).toBe("2026-12-07");
    expect(weekKey(SUN)).toBe("2026-12-07");
    expect(weekKey(new Date(2026, 11, 14, 0, 0, 1))).toBe("2026-12-14");
    expect(weekKey(new Date(2026, 0, 1))).toBe("2025-12-29");
  });
  it("weekStart is local midnight on the Monday", () => {
    const s = weekStart(SUN);
    expect([s.getFullYear(), s.getMonth(), s.getDate(), s.getHours(), s.getMinutes()]).toEqual([2026, 11, 7, 0, 0]);
  });
  it("counts the days left, today included", () => {
    expect(daysLeftInWeek(MON)).toBe(7);
    expect(daysLeftInWeek(WED)).toBe(5);
    expect(daysLeftInWeek(SUN)).toBe(1);
  });
  it("the week index is the same all week and goes up by one each week, all year", () => {
    expect(weekIndex(MON)).toBe(weekIndex(SUN));
    let day = new Date(2026, 0, 5);
    let before = weekIndex(day);
    for (let w = 0; w < 60; w++) {
      day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 7);
      const now = weekIndex(day);
      expect(now, `week of ${weekKey(day)}`).toBe(before + 1);
      before = now;
    }
  });
});

describe("the missions", () => {
  it("have unique ids, steps with unique ids, and real labs", () => {
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length);
    for (const m of MISSIONS) {
      expect(LABS).toContain(m.lab);
      expect(new Set(m.steps.map((s) => s.id)).size).toBe(m.steps.length);
      for (const s of m.steps) if (s.kind === "lab") expect(LABS).toContain(s.lab);
    }
  });
  it("every challenge step names a challenge in the catalog", () => {
    for (const m of MISSIONS) for (const s of m.steps) if (s.kind === "challenge") expect(CATALOG.some((c) => c.id === s.challengeId), s.challengeId).toBe(true);
  });
  it("every challenge in a mission can be passed: its reference answer passes", () => {
    for (const m of MISSIONS) for (const s of m.steps) {
      if (s.kind !== "challenge") continue;
      const c = CATALOG.find((x) => x.id === s.challengeId)!;
      expect(evaluate(c, c.reference, CHECKERS).passed, c.id).toBe(true);
    }
  });
  it("the first mission is about the pipeline: one lab step, then predict, diagnose and repair", () => {
    expect(MISSIONS[0]).toBe(fixBrokenPipeline);
    expect(fixBrokenPipeline.lab).toBe("pipeline");
    expect(fixBrokenPipeline.steps.map((s) => s.kind)).toEqual(["lab", "challenge", "challenge", "challenge"]);
    expect(fixBrokenPipeline.steps.map((s) => (s.kind === "challenge" ? s.challengeId : s.lab))).toEqual([
      "pipeline", "predict-pipeline-dependency-chain", "find-bug-pipeline-forwarding", "pipeline-pick-branch-policy",
    ]);
    for (const s of fixBrokenPipeline.steps) if (s.kind === "challenge") expect(CATALOG.find((c) => c.id === s.challengeId)!.lab).toBe("pipeline");
  });
  it("rotate by week, and give the same mission on every day of one week", () => {
    const a: Mission = { ...fixBrokenPipeline, id: "a" }, b: Mission = { ...fixBrokenPipeline, id: "b" };
    const next = new Date(2026, 11, 14, 9, 0, 0);
    expect(pickMission([a, b], MON).id).toBe(pickMission([a, b], SUN).id);
    expect(pickMission([a, b], WED).id).not.toBe(pickMission([a, b], next).id);
    expect(pickMission([a], WED).id).toBe("a");
  });
  it("need at least one mission", () => {
    expect(() => pickMission([], WED)).toThrow();
  });
});

describe("the weekly plan", () => {
  it("for a new learner nothing is done and the first step is current", () => {
    const p = plan(data());
    expect(p.week).toBe("2026-12-07");
    expect(p.daysLeft).toBe(5);
    expect(p.mission.id).toBe("fix-a-broken-pipeline");
    expect([p.doneCount, p.total, p.complete]).toEqual([0, 4, false]);
    expect(p.steps.map((s) => s.current)).toEqual([true, false, false, false]);
    expect(p.steps.every((s) => !s.done && !s.passedBefore)).toBe(true);
  });
  it("takes the challenge titles from the catalog", () => {
    const p = plan(data());
    for (const s of p.steps.filter((x) => x.kind === "challenge")) expect(s.challengeTitle).toBe(CATALOG.find((c) => c.id === s.challengeId)!.title);
    expect(byId(p, "see-the-damage").challengeId).toBeNull();
    expect(byId(p, "see-the-damage").lab).toBe("pipeline");
  });
  it("a challenge is done when it was passed this week, and a failed attempt does not count", () => {
    const id = "predict-pipeline-dependency-chain";
    expect(byId(plan(data([attempt(id, WED.getTime(), false)])), "measure-the-damage").done).toBe(false);
    expect(byId(plan(data([attempt(id, WED.getTime(), true)])), "measure-the-damage").done).toBe(true);
    expect(byId(plan(data([attempt(id, MON.getTime(), true)])), "measure-the-damage").done).toBe(true);
  });
  it("a pass from an earlier week does not count, and the step says it was passed before", () => {
    const s = byId(plan(data([attempt("find-bug-pipeline-forwarding", LAST_WEEK, true)])), "diagnose");
    expect([s.done, s.passedBefore]).toEqual([false, true]);
  });
  it("a pass made on Sunday night does not carry into the next week", () => {
    const monday = new Date(2026, 11, 14, 8, 0, 0);
    const d = data([attempt("pipeline-pick-branch-policy", SUN.getTime(), true)]);
    expect(byId(plan(d, SUN), "repair").done).toBe(true);
    const s = byId(plan(d, monday), "repair");
    expect([s.done, s.passedBefore]).toEqual([false, true]);
  });
  it("the lab step is done by a visit from the mission this week, and by nothing else", () => {
    expect(byId(plan(data([], [visit("see-the-damage")])), "see-the-damage").done).toBe(true);
    expect(byId(plan(data([], [visit("see-the-damage", "2026-11-30")])), "see-the-damage").done).toBe(false);
    expect(byId(plan(data([], [visit("see-the-damage", "2026-12-07", "another-mission")])), "see-the-damage").done).toBe(false);
    expect(byId(plan(data([], [{ name: "lesson_opened", at: WED.getTime(), props: { lessonId: "x" } }])), "see-the-damage").done).toBe(false);
  });
  it("steps can be done in any order, and the current step is the first one left", () => {
    const p = plan(data([attempt("pipeline-pick-branch-policy", WED.getTime(), true)]));
    expect(p.doneCount).toBe(1);
    expect(p.steps.map((s) => s.done)).toEqual([false, false, false, true]);
    expect(p.steps.map((s) => s.current)).toEqual([true, false, false, false]);
    const q = plan(data([attempt("predict-pipeline-dependency-chain", WED.getTime(), true)], [visit("see-the-damage")]));
    expect(q.steps.map((s) => s.current)).toEqual([false, false, true, false]);
  });
  it("is complete when every step is done", () => {
    const d = data(
      ["predict-pipeline-dependency-chain", "find-bug-pipeline-forwarding", "pipeline-pick-branch-policy"].map((id) => attempt(id, WED.getTime(), true)),
      [visit("see-the-damage")],
    );
    const p = plan(d);
    expect([p.doneCount, p.complete]).toEqual([4, true]);
    expect(p.steps.some((s) => s.current)).toBe(false);
  });
  it("is the same on every day of the week apart from the days left", () => {
    const d = data([attempt("find-bug-pipeline-forwarding", WED.getTime(), true)], [visit("see-the-damage")]);
    const strip = (p: ReturnType<typeof plan>) => ({ ...p, daysLeft: 0 });
    expect(strip(plan(d, MON))).toEqual(strip(plan(d, SUN)));
  });
  it("does not change the saved data", () => {
    const d = data([attempt("find-bug-pipeline-forwarding", WED.getTime(), true)], [visit("see-the-damage")]);
    const copy = JSON.parse(JSON.stringify(d));
    plan(d);
    expect(d).toEqual(copy);
  });
});
