import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CATALOG } from "../challenges/catalog";
import { emptyData, type ProgressData } from "../progress/types";
import { progressFor } from "../progress";
import { PracticeList } from "./PracticeList";
import { ANY, filterChoices, isFiltered, NO_FILTERS, practiceRows, suggestionTag } from "./practice";

const progressOf = (d: ProgressData) => (c: (typeof CATALOG)[number]) => progressFor(d, c);
const pass = (id: string) => ({ challengeId: id, at: 1, passed: true, publicPassed: 1, publicTotal: 1, hiddenPassed: 0, hiddenTotal: 0, hintsUsed: 0, submission: null });
const fail = (id: string) => ({ ...pass(id), passed: false });
const html = (d: ProgressData, persistent = true) => renderToStaticMarkup(<PracticeList data={d} persistent={persistent} onOpen={() => undefined} />);

describe("practice rows", () => {
  const sug = { challengeId: CATALOG[5].id, tag: "Suggested" as const };
  it("lists every challenge in catalog order, with the suggested one pinned first", () => {
    const rows = practiceRows(CATALOG, progressOf(emptyData()), sug, NO_FILTERS);
    expect(rows).toHaveLength(CATALOG.length);
    expect(rows[0].challenge.id).toBe(CATALOG[5].id);
    expect(rows[0].tag).toBe("Suggested");
    expect(rows.slice(1).map((r) => r.challenge.id)).toEqual(CATALOG.filter((c) => c.id !== CATALOG[5].id).map((c) => c.id));
  });
  it("filters by lab, type and status together", () => {
    const d = { ...emptyData(), attempts: [pass(CATALOG[0].id), fail(CATALOG[1].id)] };
    const status = (s: string) => practiceRows(CATALOG, progressOf(d), null, { ...NO_FILTERS, status: s }).map((r) => r.challenge.id);
    expect(status("passed")).toEqual([CATALOG[0].id]);
    expect(status("tried")).toEqual([CATALOG[1].id]);
    expect(status("new")).toHaveLength(CATALOG.length - 2);
    const lab = CATALOG[0].lab;
    expect(practiceRows(CATALOG, progressOf(d), null, { ...NO_FILTERS, lab }).every((r) => r.challenge.lab === lab)).toBe(true);
    expect(practiceRows(CATALOG, progressOf(d), null, { lab: ANY, type: CATALOG[0].type, status: "passed" })).toHaveLength(1);
  });
  it("does not pin a suggestion that the filters hide", () => {
    const other = CATALOG.find((c) => c.lab !== CATALOG[5].lab)!.lab;
    const rows = practiceRows(CATALOG, progressOf(emptyData()), sug, { ...NO_FILTERS, lab: other });
    expect(rows.some((r) => r.tag)).toBe(false);
  });
  it("offers only labs and types the catalog has, and every status", () => {
    const c = filterChoices(CATALOG);
    expect(c.lab.map((o) => o.value)).toEqual([ANY, ...new Set(CATALOG.map((x) => x.lab))]);
    expect(c.type.map((o) => o.value)).toEqual([ANY, ...new Set(CATALOG.map((x) => x.type))]);
    expect(c.status.map((o) => o.value)).toEqual([ANY, "new", "tried", "passed"]);
    expect(isFiltered(NO_FILTERS)).toBe(false);
    expect(isFiltered({ ...NO_FILTERS, lab: "cpu" })).toBe(true);
  });
  it("names the pin from the home screen label", () => {
    expect([suggestionTag("Continue the challenge"), suggestionTag("Practise again"), suggestionTag("Open the challenge")]).toEqual(["Continue", "Review", "Suggested"]);
  });
});

describe("practice page", () => {
  const m = html(emptyData());
  it("is one table with a row per challenge, not a wall of cards", () => {
    expect(m).toContain("Practice");
    expect(m.match(/<tbody>/g)).toHaveLength(1);
    expect(m.match(/<tr[ >]/g)).toHaveLength(CATALOG.length + 1);
    for (const h of ["Challenge", "Type", "Lab", "Status"]) expect(m).toContain(`>${h}</th>`);
    expect(m).not.toContain("arena-card");
    expect(m).not.toContain("Challenge Arena");
  });
  it("has filters, a count and the suggested challenge first", () => {
    for (const l of ['aria-label="Lab"', 'aria-label="Type"', 'aria-label="Status"', "All labs", "All types", "Any status", `${CATALOG.length} of ${CATALOG.length} shown`, `0 of ${CATALOG.length} passed`]) expect(m).toContain(l);
    expect(m.indexOf("Suggested")).toBeGreaterThan(0);
    expect(m.indexOf("Suggested")).toBeLessThan(m.indexOf(CATALOG[CATALOG.length - 1].title));
  });
  it("shows a status word and a shape for every row, never colour alone", () => {
    expect(m.match(/Not started/g)?.length).toBeGreaterThanOrEqual(CATALOG.length);
    expect(html({ ...emptyData(), attempts: [pass(CATALOG[0].id)] })).toContain("✓");
  });
  it("leaves the Type column out on a phone, so Lab and Status are not cut off", () => {
    expect(m.match(/k-hide-narrow/g)).toHaveLength(CATALOG.length + 1);
  });
  it("warns when the browser cannot save", () => {
    expect(m).not.toContain("not letting the page save");
    expect(html(emptyData(), false)).toContain("not letting the page save");
  });
});
