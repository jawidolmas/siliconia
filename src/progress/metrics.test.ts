import { describe, expect, it } from "vitest";
import { emptyData, summarize, type AppEvent, type ProgressData } from "./index";

const data = (events: AppEvent[]): ProgressData => ({ ...emptyData(), events });
const ev = (name: string, at: number, props?: AppEvent["props"]): AppEvent => ({ name, at, props });
const MIN = 60_000;
const day = (d: number, h = 10) => new Date(2026, 11, d, h, 0, 0).getTime();

describe("summarize: visit length", () => {
  it("is empty for a new learner", () => {
    expect(summarize(emptyData())).toMatchObject({ sessionMs: [], avgSessionMs: null, activeDays: 0, dailyLoopsCompleted: 0, missionsCompleted: 0 });
  });
  it("takes the largest report of each visit, because each report is the total so far", () => {
    const m = summarize(data([
      ev("session_start", 0), ev("session_end", 60_000, { ms: 60_000 }), ev("session_end", 900_000, { ms: 300_000 }),
      ev("session_start", 5_000_000), ev("session_end", 5_100_000, { ms: 100_000 }),
    ]));
    expect(m.sessionMs).toEqual([300_000, 100_000]);
    expect(m.avgSessionMs).toBe(200_000);
    expect(m.sessions).toBe(2);
  });
  it("skips a visit that never reported, and a report with no visit before it", () => {
    const m = summarize(data([
      ev("session_end", 10, { ms: 999 }),
      ev("session_start", 1_000), ev("session_start", 2_000), ev("session_end", 3_000, { ms: 45_000 }),
    ]));
    expect(m.sessionMs).toEqual([45_000]);
    expect(m.sessions).toBe(2);
  });
  it("ignores reports with a bad length", () => {
    const m = summarize(data([
      ev("session_start", 0),
      ev("session_end", 1, { ms: -5 }), ev("session_end", 2, { ms: Number.NaN }), ev("session_end", 3, { ms: "12" }), ev("session_end", 4),
    ]));
    expect(m.sessionMs).toEqual([]);
    expect(m.avgSessionMs).toBeNull();
  });
  it("keeps the older activation numbers as they were", () => {
    const m = summarize(data([ev("session_start", 1_000), ev("session_end", 61_000, { ms: 60_000 })]));
    expect(m.lastSessionMs).toBe(60_000);
  });
});

describe("summarize: active days", () => {
  it("counts the local days on which a visit started, each once", () => {
    const m = summarize(data([ev("session_start", day(7)), ev("session_start", day(7, 20)), ev("session_start", day(9)), ev("session_start", day(14, 1))]));
    expect(m.activeDays).toBe(3);
  });
  it("does not count days with only other events", () => {
    expect(summarize(data([ev("challenge_opened", day(7), { challengeId: "a" })])).activeDays).toBe(0);
  });
});

describe("summarize: completions", () => {
  it("counts each day of the daily loop once", () => {
    const m = summarize(data([
      ev("daily_complete", 1, { day: "2026-12-08" }), ev("daily_complete", 2, { day: "2026-12-08" }), ev("daily_complete", 3, { day: "2026-12-09" }),
      ev("daily_complete", 4), ev("daily_complete", 5, { day: 7 }),
    ]));
    expect(m.dailyLoopsCompleted).toBe(2);
  });
  it("counts each mission and week once", () => {
    const m = summarize(data([
      ev("mission_complete", 1, { mission: "a", week: "2026-12-07" }), ev("mission_complete", 2, { mission: "a", week: "2026-12-07" }),
      ev("mission_complete", 3, { mission: "a", week: "2026-12-14" }), ev("mission_complete", 4, { mission: "b", week: "2026-12-14" }),
      ev("mission_complete", 5, { mission: "a" }),
    ]));
    expect(m.missionsCompleted).toBe(3);
  });
  it("ignores completion events under another name", () => {
    expect(summarize(data([ev("daily_step", 1, { day: "2026-12-09" }), ev("mission_step", 2, { mission: "a", week: "w" })]))).toMatchObject({ dailyLoopsCompleted: 0, missionsCompleted: 0 });
  });
  it("does not change the data it reads", () => {
    const d = data([ev("session_start", 1), ev("session_end", 2, { ms: 5_000 }), ev("daily_complete", 3, { day: "x" })]);
    const copy = JSON.parse(JSON.stringify(d));
    summarize(d);
    expect(d).toEqual(copy);
    expect(MIN).toBe(60_000);
  });
});
