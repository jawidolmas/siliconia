import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CATALOG } from "../challenges/catalog";
import { LESSONS, newLessonProgress, type Lesson } from "../lessons";
import { LessonPage, outlineOf } from "./LessonPage";
import css from "./lesson.css?raw";

const noop = () => undefined;
const page = (l: Lesson, passed: string[] = [], revealed: number[] = []) =>
  renderToStaticMarkup(<LessonPage lesson={l} progress={{ ...newLessonProgress(), predictionsRevealed: revealed }} passed={new Set(passed)} onReveal={noop} onOpenLab={noop} onOpenChallenge={noop} onBack={noop} />);
const full = LESSONS.find((l) => l.blocks.some((b) => b.kind === "predict") && l.blocks.some((b) => b.kind === "lab"))!;
const text = (s: string) => s.replace(/'/g, "&#x27;");

describe("lesson page", () => {
  const m = page(full);
  it("reads in a column of 68 characters, with the outline, lab and challenges in a right column", () => {
    expect(css).toMatch(/grid-template-columns:\s*minmax\(0,\s*68ch\)/);
    expect(m.indexOf('class="lesson-read"')).toBeLessThan(m.indexOf('class="lesson-aside"'));
    for (const w of ["Outline", "Try it in the lab", "Challenges"]) expect(m).toContain(w);
  });
  it("keeps Predict first inline and puts the lab in the right column, not in the reading", () => {
    const reading = m.slice(m.indexOf('class="lesson-read"'), m.indexOf('class="lesson-aside"'));
    expect(reading).toContain("Predict first");
    expect(reading).not.toContain("lab</button>");
    expect(m.slice(m.indexOf('class="lesson-aside"'))).toMatch(/Open the \w+ lab/);
  });
  it("calls the list Learn and has one primary button, on the first challenge not yet passed", () => {
    expect(m).toContain("Learn</button>");
    expect(m).not.toContain("All lessons");
    expect(m.match(/k-btn-primary/g)).toHaveLength(1);
    const allPassed = page(full, full.challenges);
    expect(allPassed).not.toContain("k-btn-primary");
    expect(allPassed).toContain("this lesson is done");
  });
  it("lists the challenges with their type and what is passed", () => {
    for (const id of full.challenges) expect(m).toContain(text(CATALOG.find((c) => c.id === id)!.title));
    expect(page(full, [full.challenges[0]])).toContain(`1 of ${full.challenges.length} passed`);
  });
  it("shows the answer to a prediction only once asked for", () => {
    const i = full.blocks.findIndex((b) => b.kind === "predict");
    const answer = text((full.blocks[i] as { answer: string }).answer);
    expect(m).toContain("Show the answer");
    expect(m).not.toContain(answer);
    const all = full.blocks.flatMap((b, k) => (b.kind === "predict" ? [k] : []));
    const shown = page(full, [], all);
    expect(shown).toContain(answer);
    expect(shown).not.toContain("Show the answer");
  });
  it("is as wide as its two columns and centred, so nothing is left empty at the right", () => {
    expect(css).toMatch(/\.lesson \{[^}]*max-width: 1000px[^}]*margin: 0 auto/);
    const grid = css.split("\n").find((l) => l.startsWith(".lesson-grid {")) ?? "";
    expect(grid).toMatch(/minmax\(280px, 1fr\)/);
    expect(grid).not.toContain("justify-content");
  });
  it("lets the right column scroll with the page, never inside itself", () => {
    const aside = css.split("\n").find((l) => l.startsWith(".lesson-aside {")) ?? "";
    expect(aside).not.toMatch(/overflow|max-height|sticky/);
  });
  it("shows the time as plain text, not a status badge with an empty circle", () => {
    expect(m).toContain('class="lesson-time"');
    expect(m).not.toMatch(/k-badge[^>]*>[^<]*<span[^>]*>○<\/span> \d+ min/);
  });
  it("never links to a #name, which would leave the lesson", () => {
    expect(m).not.toMatch(/href="#/);
  });
  it("no longer carries the Practice page class, which gave the old lesson page that page's padding", () => {
    expect(m).not.toMatch(/class="[^"]*\bpractice\b/);
  });
});

describe("outline", () => {
  it("follows the lesson: read, each prediction, the lab, the challenges", () => {
    const o = outlineOf(full, newLessonProgress(), 0);
    expect(o[0].label).toBe("Read");
    expect(o.at(-1)!.label).toBe(`Challenges 0 of ${full.challenges.length}`);
    expect(o.some((x) => x.label.startsWith("Predict first"))).toBe(true);
    expect(o.some((x) => x.label.startsWith("Try it in the"))).toBe(true);
    expect(new Set(o.map((x) => x.id)).size).toBe(o.length);
  });
  it("marks a revealed prediction and finished challenges as done", () => {
    const i = full.blocks.findIndex((b) => b.kind === "predict");
    const o = outlineOf(full, { opened: true, predictionsRevealed: [i] }, full.challenges.length);
    expect(o.find((x) => x.label.startsWith("Predict first"))!.done).toBe(true);
    expect(o.at(-1)!.done).toBe(true);
  });
  it("works for every lesson", () => {
    for (const l of LESSONS) expect(page(l)).toContain(text(l.title));
  });
});
