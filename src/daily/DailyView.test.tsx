import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CATALOG } from "../challenges/catalog";
import { CONCEPTS } from "../concepts";
import { LESSONS } from "../lessons";
import { emptyData, type ProgressData } from "../progress/types";
import { DailyView, firstOpenStep, type DailyViewProps } from "./DailyView";
import { buildDailyPlan, dayKey, dayStart, type StepId } from "./index";
import css from "./daily.css?raw";

const NOW = new Date(2026, 11, 9, 10, 0, 0);
const noop = () => undefined;
const planOf = (data: ProgressData) => buildDailyPlan({ day: dayKey(NOW), dayStartMs: dayStart(NOW), now: NOW.getTime(), concepts: CONCEPTS, catalog: CATALOG, lessons: LESSONS, data });
const learned = (): ProgressData => ({
  ...emptyData(),
  attempts: CATALOG.map((c) => ({ challengeId: c.id, at: NOW.getTime() - 3 * 86_400_000, passed: true, publicPassed: 1, publicTotal: 1, hiddenPassed: 0, hiddenTotal: 0, hintsUsed: 0, submission: null })),
});
const openedToday: ProgressData = { ...emptyData(), events: [{ name: "lesson_opened", at: NOW.getTime(), props: { lessonId: LESSONS[0].id, first: true } }] };
const view = (data: ProgressData, active: StepId, o: Partial<DailyViewProps> = {}) =>
  renderToStaticMarkup(
    <DailyView plan={planOf(data)} active={active} onActive={noop} typed={{}} onTyped={noop} result={null} onCheckRecall={noop} text="" onText={noop} compared={false} onCompare={noop}
      onOpenLesson={noop} onOpenLab={noop} onOpenChallenge={noop} {...o} />,
  );

describe("daily loop page", () => {
  const m = view(emptyData(), "discover");
  it("shows five dots and exactly one step, not a stack of five cards", () => {
    expect(m.match(/class="daily-dot[ "]/g)).toHaveLength(5);
    expect(m.match(/k-panel"/g)).toHaveLength(1);
    expect(m).toContain("Step 2 of 5: Discover");
    expect(m).not.toContain("daily-steps");
  });
  it("marks the current dot with aria-current and names every step", () => {
    expect(m.match(/aria-current="step"/g)).toHaveLength(1);
    for (const n of ["Recall", "Discover", "Experiment", "Challenge", "Explain"]) expect(m).toContain(`>${n}`);
  });
  it("has one task and one primary button, with Skip and Back quiet", () => {
    expect(m.match(/k-btn-primary/g)).toHaveLength(1);
    expect(m).toContain("Open the lesson");
    expect(m).toContain("Skip this step");
    expect(m).toContain("Back");
  });
  it("keeps the rule behind a ? and the page short", () => {
    expect(m).toContain('aria-label="Help: Daily loop"');
    expect(m).not.toContain("Do them in order</p>");
    expect(m).toContain("0 of 5 steps today");
  });
  it("disables Back on the first step and has no Skip on the last", () => {
    expect(view(emptyData(), "recall")).toMatch(/<button[^>]*disabled[^>]*>Back/);
    expect(view(emptyData(), "explain")).not.toContain("Skip this step");
  });
  it("opens on the first step that is not done", () => {
    expect(firstOpenStep(planOf(emptyData()))).toBe("discover");
    expect(firstOpenStep(planOf(openedToday))).toBe("experiment");
  });
});

describe("daily steps", () => {
  const data = learned();
  it("recall: a fresh example with labelled fields and a Check button", () => {
    const m = view(data, "recall");
    expect(planOf(data).recall).not.toBeNull();
    expect(m).toContain("Bring back");
    expect(m).toContain('aria-label="Recall answer"');
    expect(m).toMatch(/for="recall-\w+"/);
    expect(m).toContain("Check");
    expect(m.match(/k-btn-primary/g)).toHaveLength(1);
  });
  it("recall: shows the verdict with an icon and words", () => {
    const plan = planOf(data);
    const ok = view(data, "recall", { result: { correct: true, wrong: [] } });
    expect(ok).toContain("Correct. It will come back later than last time.");
    const bad = view(data, "recall", { result: { correct: false, wrong: ["x"] } });
    expect(bad).toContain("Not quite. The answer is");
    expect(bad).toContain(Object.values(plan.recall!.example.answer).length ? " = " : "");
    expect(view(data, "recall", { result: { correct: false, wrong: [], error: "Fill in x." } })).toContain('role="alert"');
  });
  it("experiment and challenge each offer one button that says what it opens", () => {
    expect(view(emptyData(), "experiment")).toMatch(/Open the \w+ lab/);
    expect(view(emptyData(), "challenge")).toContain("Open the challenge");
    expect(view(data, "challenge")).toMatch(/Open the challenge|Every challenge passed/);
  });
  it("explain: a text box and a Compare button that waits for ten characters, then the reference", () => {
    const m = view(data, "explain");
    expect(m).toContain('aria-label="Your explanation"');
    expect(m).toMatch(/<button[^>]*disabled[^>]*>Compare with a reference explanation/);
    expect(view(data, "explain", { text: "It flips every bit and adds one." })).not.toMatch(/<button[^>]*disabled[^>]*>Compare/);
    const after = view(data, "explain", { compared: true, text: "It flips every bit and adds one." });
    expect(after).toContain("Reference explanation");
    expect(after).toContain("Done today");
    expect(after).not.toContain("Compare with a reference explanation");
    expect(after).not.toContain("Skip this step");
  });
  it("a finished step gets a primary Next step, and its own button turns secondary", () => {
    const m = view(openedToday, "discover");
    expect(m).toContain("Done today");
    expect(m).toContain("Next step");
    expect(m).not.toContain("Skip this step");
    expect(m.match(/k-btn-primary/g)).toHaveLength(1);
    expect(m).toMatch(/k-btn-secondary[^>]*>(Open|Review) the lesson/);
  });
  it("says when a step has nothing to do, and offers Skip as the one primary button", () => {
    const m = view(emptyData(), "recall");
    expect(m).toContain("Nothing to recall yet");
    expect(m).toContain("Skip this step");
    expect(m.match(/k-btn-primary/g)).toHaveLength(1);
  });
});

describe("daily loop styles", () => {
  it("keeps the page narrow, one column, with tokens only", () => {
    expect(css).toMatch(/\.daily \{[^}]*max-width: 760px/);
    expect(css).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
});
