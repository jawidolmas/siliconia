import { describe, expect, it } from "vitest";
import { STEP_IDS, type DailyPlan, type StepId } from "../daily";
import type { MissionPlan } from "../mission";
import { emptyData, LocalStore, MemoryStorage, type AppEvent } from "../progress";
import { MAX_STRETCH_MS, pendingCompletions, SessionClock, trackSession, type PageLike } from "./index";

/** A stand-in for `document` and `window`: handlers by name, and a way to fire them. */
class FakePage implements PageLike {
  visibilityState = "visible";
  handlers = new Map<string, Set<() => void>>();
  addEventListener(type: string, fn: () => void) { (this.handlers.get(type) ?? this.handlers.set(type, new Set()).get(type)!).add(fn); }
  removeEventListener(type: string, fn: () => void) { this.handlers.get(type)?.delete(fn); }
  fire(type: string) { this.handlers.get(type)?.forEach((f) => f()); }
  count() { return [...this.handlers.values()].reduce((n, s) => n + s.size, 0); }
}
const MIN = 60_000;

describe("SessionClock", () => {
  it("counts the time the page was visible", () => {
    const c = new SessionClock(1_000);
    expect(c.elapsed(1_000)).toBe(0);
    expect(c.elapsed(31_000)).toBe(30_000);
  });
  it("does not count time while the page is hidden", () => {
    const c = new SessionClock(0);
    c.pause(2 * MIN);
    expect(c.elapsed(60 * MIN)).toBe(2 * MIN);
    c.resume(60 * MIN);
    expect(c.elapsed(61 * MIN)).toBe(3 * MIN);
  });
  it("caps one stretch, so a tab left on screen does not look like a long visit", () => {
    const c = new SessionClock(0);
    expect(c.elapsed(10 * 60 * MIN)).toBe(MAX_STRETCH_MS);
    c.pause(10 * 60 * MIN);
    expect(c.elapsed(11 * 60 * MIN)).toBe(MAX_STRETCH_MS);
    c.resume(11 * 60 * MIN);
    expect(c.elapsed(11 * 60 * MIN + 5 * MIN)).toBe(MAX_STRETCH_MS + 5 * MIN);
  });
  it("starts paused when the page opens hidden, and ignores a clock that goes backwards", () => {
    const c = new SessionClock(5_000, false);
    expect(c.elapsed(99_000)).toBe(0);
    c.resume(10_000);
    expect(c.elapsed(4_000)).toBe(0);
    c.pause(3_000);
    expect(c.elapsed(50_000)).toBe(0);
  });
  it("pause and resume twice in a row change nothing", () => {
    const c = new SessionClock(0);
    c.pause(MIN); c.pause(5 * MIN);
    expect(c.elapsed(9 * MIN)).toBe(MIN);
    c.resume(10 * MIN); c.resume(20 * MIN);
    expect(c.elapsed(11 * MIN)).toBe(2 * MIN);
  });
});

describe("trackSession", () => {
  const setup = () => {
    const t = { now: 1_000_000 };
    const store = new LocalStore(new MemoryStorage(), () => t.now);
    const doc = new FakePage(), win = new FakePage();
    const stop = trackSession(store, doc, win, () => t.now);
    const hide = () => { doc.visibilityState = "hidden"; doc.fire("visibilitychange"); };
    const show = () => { doc.visibilityState = "visible"; doc.fire("visibilitychange"); };
    const ends = async () => (await store.load()).events.filter((e) => e.name === "session_end").map((e) => e.props!.ms);
    return { t, store, doc, win, stop, hide, show, ends };
  };

  it("saves the active length when the page is hidden", async () => {
    const s = setup();
    s.t.now += 90_000; s.hide();
    expect(await s.ends()).toEqual([90_000]);
  });
  it("leaves out the time in the background, and each report is the total so far", async () => {
    const s = setup();
    s.t.now += 60_000; s.hide();
    s.t.now += 20 * MIN; s.show();
    s.t.now += 30_000; s.hide();
    expect(await s.ends()).toEqual([60_000, 90_000]);
  });
  it("saves when the page is closed", async () => {
    const s = setup();
    s.t.now += 40_000; s.win.fire("pagehide");
    expect(await s.ends()).toEqual([40_000]);
  });
  it("ignores a blink under a second, and tab switches that add under five seconds", async () => {
    const s = setup();
    s.t.now += 500; s.hide(); s.t.now += MIN; s.show();
    expect(await s.ends()).toEqual([]);
    s.t.now += 30_000; s.hide(); s.t.now += MIN; s.show();
    s.t.now += 2_000; s.hide();
    expect(await s.ends()).toEqual([30_500]);
  });
  it("does not save anything while the page stays visible", async () => {
    const s = setup();
    s.t.now += 10 * MIN;
    expect(await s.ends()).toEqual([]);
  });
  it("starts paused when the page opens in the background", async () => {
    const t = { now: 0 };
    const store = new LocalStore(new MemoryStorage(), () => t.now);
    const doc = new FakePage(), win = new FakePage();
    doc.visibilityState = "hidden";
    trackSession(store, doc, win, () => t.now);
    t.now += 10 * MIN; doc.visibilityState = "visible"; doc.fire("visibilitychange");
    t.now += 20_000; doc.visibilityState = "hidden"; doc.fire("visibilitychange");
    expect((await store.load()).events.map((e) => e.props!.ms)).toEqual([20_000]);
  });
  it("stops listening when it is stopped", () => {
    const s = setup();
    expect(s.doc.count() + s.win.count()).toBe(2);
    s.stop();
    expect(s.doc.count() + s.win.count()).toBe(0);
  });
});

const PLAN_DAY = "2026-12-09";
/** A daily plan with every step present, apart from the ones named, and the ones named in `done` done. */
const dailyPlan = (done: StepId[], absent: StepId[] = []): DailyPlan => {
  const step = (id: StepId) => (absent.includes(id) ? null : ({} as never));
  return {
    day: PLAN_DAY, focus: null,
    recall: step("recall"), discover: step("discover"), experiment: step("experiment"), challenge: step("challenge"), explain: step("explain"),
    done: Object.fromEntries(STEP_IDS.map((s) => [s, done.includes(s)])) as Record<StepId, boolean>,
  };
};
const missionPlan = (complete: boolean, week = "2026-12-07"): MissionPlan => ({
  week, daysLeft: 5, mission: { id: "fix-a-broken-pipeline", title: "t", story: "s", lab: "pipeline" }, steps: [], doneCount: complete ? 4 : 1, total: 4, complete,
});
const ev = (name: string, props: AppEvent["props"]): AppEvent => ({ name, at: 1, props });

describe("pendingCompletions", () => {
  it("is empty when nothing is complete or there are no plans", () => {
    expect(pendingCompletions({ daily: null, mission: null, events: [] })).toEqual([]);
    expect(pendingCompletions({ daily: dailyPlan(["recall"]), mission: missionPlan(false), events: [] })).toEqual([]);
  });
  it("asks for daily_complete when every step is done", () => {
    expect(pendingCompletions({ daily: dailyPlan([...STEP_IDS]), mission: null, events: [] })).toEqual([{ name: "daily_complete", props: { day: PLAN_DAY } }]);
  });
  it("counts steps with nothing to do as complete, as the loop does", () => {
    const p = dailyPlan(["challenge"], ["recall", "discover", "experiment", "explain"]);
    expect(pendingCompletions({ daily: p, mission: null, events: [] })).toHaveLength(1);
  });
  it("does not call a day complete when there was nothing to do and nothing was done", () => {
    const p = dailyPlan([], [...STEP_IDS]);
    expect(pendingCompletions({ daily: p, mission: null, events: [] })).toEqual([]);
  });
  it("asks only once per day, and again on another day", () => {
    const done = dailyPlan([...STEP_IDS]);
    expect(pendingCompletions({ daily: done, mission: null, events: [ev("daily_complete", { day: PLAN_DAY })] })).toEqual([]);
    expect(pendingCompletions({ daily: done, mission: null, events: [ev("daily_complete", { day: "2026-12-08" })] })).toHaveLength(1);
  });
  it("asks for mission_complete when the mission is complete, once per mission and week", () => {
    const m = missionPlan(true);
    expect(pendingCompletions({ daily: null, mission: m, events: [] })).toEqual([{ name: "mission_complete", props: { mission: "fix-a-broken-pipeline", week: "2026-12-07" } }]);
    expect(pendingCompletions({ daily: null, mission: m, events: [ev("mission_complete", { mission: "fix-a-broken-pipeline", week: "2026-12-07" })] })).toEqual([]);
    expect(pendingCompletions({ daily: null, mission: m, events: [ev("mission_complete", { mission: "fix-a-broken-pipeline", week: "2026-11-30" })] })).toHaveLength(1);
    expect(pendingCompletions({ daily: null, mission: m, events: [ev("mission_complete", { mission: "another", week: "2026-12-07" })] })).toHaveLength(1);
  });
  it("can ask for both at once, and ignores unrelated events", () => {
    const out = pendingCompletions({ daily: dailyPlan([...STEP_IDS]), mission: missionPlan(true), events: [ev("session_start", undefined), ev("daily_step", { day: PLAN_DAY })] });
    expect(out.map((e) => e.name)).toEqual(["daily_complete", "mission_complete"]);
  });
  it("is empty after its own events are saved", () => {
    const first = pendingCompletions({ daily: dailyPlan([...STEP_IDS]), mission: missionPlan(true), events: [] });
    const saved = first.map((e) => ev(e.name, e.props));
    expect(pendingCompletions({ daily: dailyPlan([...STEP_IDS]), mission: missionPlan(true), events: saved })).toEqual([]);
    expect(emptyData().events).toEqual([]);
  });
});
