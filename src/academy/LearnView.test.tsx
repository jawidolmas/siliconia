import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CATALOG } from "../challenges/catalog";
import { CONCEPTS, computeMastery, nextAction } from "../concepts";
import { LESSONS, lessonStatus, newLessonProgress, nextLessons } from "../lessons";
import { emptyData } from "../progress/types";
import { Dashboard } from "./Dashboard";
import { LearnView } from "./LearnView";
import { groupByTopic, lessonRows, OTHER_TOPIC, topicOf, TOPIC_BY_LAB } from "./learn";

const noop = () => undefined;
const text = (s: string) => s.replace(/'/g, "&#x27;");
const rowsFor = (passed: string[] = [], opened: string[] = []) => {
  const p = new Set(passed);
  return lessonRows(LESSONS, (l) => lessonStatus(l, { ...newLessonProgress(), opened: opened.includes(l.id) }, p), p);
};
const view = (rows = rowsFor()) => {
  const next = nextLessons(LESSONS, (l) => rows.find((r) => r.lesson.id === l.id)!.status)[0];
  return renderToStaticMarkup(
    <LearnView groups={groupByTopic(rows)} done={rows.filter((r) => r.status === "done").length} total={LESSONS.length}
      suggested={rows.find((r) => r.lesson.id === next?.id && r.status !== "done") ?? null} onOpenLesson={noop} concepts={<p>CONCEPTS TAB</p>} />,
  );
};

describe("learn topics", () => {
  it("puts every lesson in exactly one topic, named after its first lab", () => {
    const groups = groupByTopic(rowsFor());
    expect(groups.flatMap((g) => g.rows)).toHaveLength(LESSONS.length);
    expect(new Set(groups.map((g) => g.topic)).size).toBe(groups.length);
    for (const l of LESSONS) {
      const lab = l.blocks.find((b) => b.kind === "lab");
      expect(topicOf(l)).toBe(lab && lab.kind === "lab" ? TOPIC_BY_LAB[lab.lab] : OTHER_TOPIC);
    }
  });
  it("keeps curriculum order inside a topic", () => {
    for (const g of groupByTopic(rowsFor())) {
      const idx = g.rows.map((r) => LESSONS.indexOf(r.lesson));
      expect(idx).toEqual([...idx].sort((a, b) => a - b));
    }
  });
});

describe("learn page", () => {
  const m = view();
  it("is called Learn, with a short title row and the rule behind a ?", () => {
    expect(m).toContain("Learn");
    expect(m).not.toContain("Academy");
    expect(m).toContain('aria-label="Help: How lessons work"');
    expect(m).toContain(`0 of ${LESSONS.length} lessons done`);
  });
  it("has the Lessons and Concepts tabs, and opens on Lessons", () => {
    expect(m).toContain(">Lessons</button>");
    expect(m).toContain(">Concepts</button>");
    expect(m).toContain('aria-selected="true"');
    expect(m).not.toContain("CONCEPTS TAB");
  });
  it("lists every lesson in tables grouped by topic, with time, challenges and status", () => {
    for (const h of ["Lesson", "Time", "Challenges", "Status"]) expect(m).toContain(`>${h}</th>`);
    expect(m.match(/class="learn-group"/g)?.length).toBe(groupByTopic(rowsFor()).length);
    for (const l of LESSONS) expect(m).toContain(text(l.title));
    expect(m).toContain("Not started");
    expect(m).not.toContain("arena-card");
  });
  it("suggests the next lesson beside the list, with the page's one primary button", () => {
    expect(m).toContain("Suggested next");
    expect(m).toContain("Start the lesson");
    expect(m.match(/k-btn-primary/g)).toHaveLength(1);
  });
  it("says Continue once a lesson is open, and shows status in words and shapes", () => {
    const r = view(rowsFor([], [LESSONS[0].id]));
    expect(r).toContain("Continue the lesson");
    expect(r).toContain("In progress");
    expect(r).toContain("◐");
  });
  it("offers no button when every lesson is done", () => {
    const r = view(rowsFor(LESSONS.flatMap((l) => l.challenges), LESSONS.map((l) => l.id)));
    expect(r).toContain("Every lesson is done");
    expect(r).not.toContain("k-btn-primary");
    expect(r).toContain(`${LESSONS.length} of ${LESSONS.length} lessons done`);
  });
});

describe("concepts tab", () => {
  const data = emptyData();
  const mastery = computeMastery(CONCEPTS, CATALOG, data);
  const ctx = { passed: new Set<string>(), lessonOpened: () => false };
  const m = renderToStaticMarkup(<Dashboard concepts={CONCEPTS} mastery={mastery} actionFor={(c) => nextAction(c, CATALOG, LESSONS, ctx)} onAction={noop} onPractise={noop} />);
  it("lists every concept in one table with its state", () => {
    expect(m.match(/<tbody>/g)).toHaveLength(1);
    expect(m.match(/<tr[ >]/g)).toHaveLength(CONCEPTS.length + 1);
    for (const h of ["Concept", "Status", "Challenges", "Next step"]) expect(m).toContain(`>${h}</th>`);
    expect(m).toContain(`0 of ${CONCEPTS.length} concepts mastered`);
  });
  it("suggests the next concept with the one primary button", () => {
    expect(m).toContain("Next concept");
    expect(m).toContain("Binary representation");
    expect(m.match(/k-btn-primary/g)).toHaveLength(1);
    expect(m).not.toContain("Worth another look</h3>");
  });
});
