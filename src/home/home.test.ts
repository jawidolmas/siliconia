import { describe, expect, it } from "vitest";
import { CATALOG } from "../challenges/catalog";
import { CONCEPTS } from "../concepts";
import { LESSONS } from "../lessons";
import { emptyData, type AppEvent, type Attempt, type ProgressData } from "../progress/types";
import { buildHomeActions } from "./actions";

const T = new Date(2026, 11, 9, 10, 0, 0).getTime();
const attempt = (challengeId: string, passed: boolean, at = T, hintsUsed = 0): Attempt =>
  ({ challengeId, at, passed, publicPassed: passed ? 1 : 0, publicTotal: 1, hiddenPassed: 0, hiddenTotal: 0, hintsUsed, submission: null });
const opened = (lessonId: string, at = T): AppEvent => ({ name: "lesson_opened", at, props: { lessonId, first: true } });
const make = (p: Partial<ProgressData> = {}): ProgressData => ({ ...emptyData(), ...p });
const actions = (d: ProgressData) => buildHomeActions({ concepts: CONCEPTS, catalog: CATALOG, lessons: LESSONS, data: d });
const passAll = (ids: string[]) => ids.map((id) => attempt(id, true));
const everything = () => make({
  attempts: passAll(CATALOG.map((c) => c.id)),
  lessons: Object.fromEntries(LESSONS.map((l) => [l.id, { opened: true, predictionsRevealed: [] }])),
});

describe("home actions for a new learner", () => {
  const a = actions(make());
  it("starts the first lesson", () => {
    expect(a.learn).toMatchObject({ kind: "lesson", targetId: LESSONS[0].id, label: "Start the lesson", detail: LESSONS[0].summary });
  });
  it("opens the lab named by the lab block of that lesson", () => {
    const block = LESSONS[0].blocks.find((b) => b.kind === "lab");
    expect(a.lab.kind).toBe("lab");
    if (block && block.kind === "lab") expect(a.lab).toMatchObject({ targetId: block.lab, detail: `Try the ideas from "${LESSONS[0].title}" on a small program of your own.` });
    else expect(a.lab.targetId).toBe("cpu");
  });
  it("offers a challenge for the suggested concept, not one already passed", () => {
    expect(a.challenge?.kind).toBe("challenge");
    expect(CATALOG.some((c) => c.id === a.challenge!.targetId)).toBe(true);
    expect(a.challenge).toMatchObject({ label: "Open the challenge", detail: "The simulator checks your answer." });
  });
});

describe("continue learning", () => {
  it("continues the lesson opened last when it is not finished, and says how far it is", () => {
    const first = LESSONS[0], second = LESSONS[1];
    const d = make({
      events: [opened(first.id, T), opened(second.id, T + 1000)],
      lessons: { [first.id]: { opened: true, predictionsRevealed: [] }, [second.id]: { opened: true, predictionsRevealed: [] } },
      attempts: [attempt(second.challenges[0], true)],
    });
    const a = actions(d).learn!;
    expect([a.targetId, a.label]).toEqual([second.id, "Continue the lesson"]);
    expect(a.detail).toBe(`1 of ${second.challenges.length} of its challenges passed.`);
  });
  it("skips a lesson whose challenges are all passed", () => {
    const first = LESSONS[0], second = LESSONS[1];
    const d = make({
      events: [opened(first.id, T), opened(second.id, T + 1000)],
      lessons: { [first.id]: { opened: true, predictionsRevealed: [] }, [second.id]: { opened: true, predictionsRevealed: [] } },
      attempts: passAll(second.challenges),
    });
    expect(actions(d).learn!.targetId).toBe(first.id);
  });
  it("uses the saved lesson state when the event log has lost the open", () => {
    const d = make({ lessons: { [LESSONS[2].id]: { opened: true, predictionsRevealed: [] } } });
    const a = actions(d).learn!;
    expect([a.targetId, a.label]).toEqual([LESSONS[2].id, "Continue the lesson"]);
  });
  it("ignores an event for a lesson that does not exist", () => {
    const d = make({ events: [opened("no-such-lesson")] });
    expect(actions(d).learn!.targetId).toBe(LESSONS[0].id);
  });
  it("starts the next lesson when every opened one is finished", () => {
    const first = LESSONS[0];
    const d = make({ events: [opened(first.id)], lessons: { [first.id]: { opened: true, predictionsRevealed: [] } }, attempts: passAll(first.challenges) });
    const a = actions(d).learn!;
    expect(a.label).toBe("Start the lesson");
    expect(a.targetId).not.toBe(first.id);
  });
  it("is null when every lesson is opened and finished", () => {
    expect(actions(everything()).learn).toBeNull();
  });
});

describe("enter the lab", () => {
  it("uses the lab of the lesson being continued", () => {
    const l = LESSONS.find((x) => x.id === "pipelining-and-data-hazards")!;
    const block = l.blocks.find((b) => b.kind === "lab")!;
    const d = make({ events: [opened(l.id)], lessons: { [l.id]: { opened: true, predictionsRevealed: [] } } });
    expect(block.kind).toBe("lab");
    const a = actions(d).lab;
    expect(a).toMatchObject({ kind: "lab", targetId: "pipeline", label: "Open the Pipeline lab" });
    // The lesson's own task says things like "the program above", so it must not be copied onto the home screen.
    expect(a.detail).toContain(l.title);
    expect(a.detail).not.toContain((block as { task: string }).task);
  });
  it("falls back to the lab of the challenge opened last, when no lesson is left to continue", () => {
    const cache = CATALOG.find((c) => c.lab === "cache")!;
    const a = actions(make({ ...everything(), lastChallengeId: cache.id })).lab;
    expect(a).toMatchObject({ kind: "lab", targetId: "cache", label: "Open the Cache lab" });
    expect(a.detail).toContain(cache.title);
  });
  it("is always there: with nothing at all it is the CPU lab", () => {
    const a = buildHomeActions({ concepts: CONCEPTS, catalog: CATALOG, lessons: [], data: make() });
    expect(a.lab).toMatchObject({ kind: "lab", targetId: "cpu", label: "Open the CPU lab" });
    expect(actions(everything()).lab.kind).toBe("lab");
  });
});

describe("solve a challenge", () => {
  it("continues the challenge opened last when it is not passed", () => {
    const c = CATALOG.find((x) => x.id === "cache-stride-array")!;
    const a = actions(make({ lastChallengeId: c.id })).challenge!;
    expect(a).toMatchObject({ targetId: c.id, label: "Continue the challenge" });
    expect(a.detail).toMatch(/opened this one last/);
  });
  it("moves on once the last challenge is passed", () => {
    const c = CATALOG[0];
    const a = actions(make({ lastChallengeId: c.id, attempts: [attempt(c.id, true)] })).challenge!;
    expect(a.targetId).not.toBe(c.id);
    expect(a.label).toBe("Open the challenge");
  });
  it("never offers a challenge that is already passed unless it is a weak pass to practise", () => {
    const d = make({ attempts: passAll(CATALOG.slice(0, 10).map((c) => c.id)) });
    const a = actions(d).challenge!;
    expect(CATALOG.slice(0, 10).some((c) => c.id === a.targetId)).toBe(false);
  });
  it("offers a weak pass again when nothing new is suggested for the concept", () => {
    const everyChallenge = CATALOG.map((c) => c.id);
    const weak = CATALOG[0];
    // Everything passed at once, apart from one first pass that took three attempts.
    const attempts = [...passAll(everyChallenge.filter((id) => id !== weak.id)), attempt(weak.id, false), attempt(weak.id, false), attempt(weak.id, true)];
    const a = actions(make({ attempts })).challenge;
    expect(a).toMatchObject({ targetId: weak.id, label: "Practise again" });
  });
  it("is null when every challenge is passed with no weak pass", () => {
    expect(actions(everything()).challenge).toBeNull();
  });
});

describe("home actions in general", () => {
  it("do not change the saved data", () => {
    const d = make({ events: [opened(LESSONS[0].id)], attempts: [attempt(CATALOG[0].id, true)], lastChallengeId: CATALOG[1].id });
    const copy = JSON.parse(JSON.stringify(d));
    actions(d);
    expect(d).toEqual(copy);
  });
  it("are the same for the same data", () => {
    const d = make({ events: [opened(LESSONS[1].id)], lastChallengeId: CATALOG[2].id });
    expect(actions(d)).toEqual(actions(d));
  });
});
