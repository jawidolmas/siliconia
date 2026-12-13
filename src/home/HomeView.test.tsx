import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CATALOG } from "../challenges/catalog";
import { LESSONS } from "../lessons";
import { emptyData, type ProgressData } from "../progress/types";
import { HomeView } from "./HomeView";
import { buildHomeView } from "./view";

const NOW = new Date(2026, 11, 9, 10, 0, 0);
const noop = () => undefined;
const html = (d: ProgressData) => renderToStaticMarkup(<HomeView model={buildHomeView(d, NOW)} onRun={noop} onMissionStep={noop} onOpenDaily={noop} />);
const words = (m: string) => m.replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/g, " ").split(/\s+/).filter(Boolean).length;
const everything = (): ProgressData => ({
  ...emptyData(),
  attempts: CATALOG.map((c) => ({ challengeId: c.id, at: NOW.getTime(), passed: true, publicPassed: 1, publicTotal: 1, hiddenPassed: 0, hiddenTotal: 0, hintsUsed: 0, submission: null })),
  lessons: Object.fromEntries(LESSONS.map((l) => [l.id, { opened: true, predictionsRevealed: [] }])),
});

describe("home screen", () => {
  const m = html(emptyData());
  it("shows what to do next, today's loop and the weekly mission", () => {
    for (const w of ["Home", "Next", "Continue learning", "Start the lesson", "Today", "0/5", "Start", "Weekly mission", "0/4"]) expect(m).toContain(w);
    expect(m).toContain(LESSONS[0].title.replace(/'/g, "&#x27;"));
  });
  it("has one primary button, and it is the lead action", () => {
    expect(m.match(/k-btn-primary/g)).toHaveLength(1);
    expect(m).toMatch(/k-btn-primary[^>]*>Start the lesson/);
  });
  it("lists the four mission steps, one marked next, each with a button that names what it opens", () => {
    expect(m.match(/<li class="home-step/g)).toHaveLength(4);
    expect(m.match(/aria-current="step"/g)).toHaveLength(1);
    expect(m.match(/aria-label="Open the (CPU lab|Cache lab|RAM lab|Pipeline lab|challenge [^"]+)"/g)).toHaveLength(4);
  });
  it("keeps its text short: about eighty words for a new learner, the rest behind a ?", () => {
    expect(words(m)).toBeLessThanOrEqual(90);
    expect(m).not.toContain("Three ways in");
    expect(m.match(/aria-label="Help: /g)?.length ?? 0).toBeGreaterThan(2);
  });
  it("never nests a panel in a panel", () => {
    expect(m.match(/k-panel"/g)).toHaveLength(3);
  });
  it("offers a challenge as the lead when every lesson is finished, and the lab is always there", () => {
    const done = html(everything());
    expect(done).not.toContain("Continue learning");
    expect(done).toContain("Enter the lab");
    expect(done.match(/k-btn-primary/g)).toHaveLength(1);
  });
});
