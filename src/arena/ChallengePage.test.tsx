import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { evaluate, type Challenge, type Verdict } from "../challenges";
import { CATALOG } from "../challenges/catalog";
import { CHECKERS } from "../challenges/checkers";
import { ChallengePage } from "./ChallengePage";
import { fieldsFor } from "./forms";

const noop = () => undefined;
const page = (c: Challenge, o: { verdict?: Verdict | null; attempts?: number; hints?: number; passed?: boolean } = {}) =>
  renderToStaticMarkup(
    <ChallengePage challenge={c} progress={{ attempts: o.attempts ?? 0, hintsRevealed: o.hints ?? 0, passed: o.passed ?? false }} verdict={o.verdict ?? null} values={{}}
      onValues={noop} onSubmit={noop} onHint={noop} onBack={noop} onOpenLab={noop} />,
  );
const hiddenOne = CATALOG.find((c) => c.cases.some((k) => k.visibility === "hidden"))!;
const failing = (c: Challenge): Verdict => ({
  challengeId: c.id, passed: false, publicPassed: 0, publicTotal: 1, hiddenPassed: 0, hiddenTotal: 0,
  cases: [{ id: "a", label: "Case A", visibility: "public", passed: false, detail: { expected: "7", actual: "5" } }],
});

describe("challenge page", () => {
  const c = CATALOG[0];
  const m = page(c);
  it("puts the question on the left and the answer on the right, in two columns", () => {
    expect(m.match(/class="challenge-col"/g)).toHaveLength(2);
    expect(m.indexOf(c.prompt.slice(0, 20).replace(/'/g, "&#x27;"))).toBeLessThan(m.indexOf("Your answer"));
    expect(m.indexOf("Your answer")).toBeLessThan(m.indexOf("Hints"));
    expect(m.indexOf("Hints")).toBeLessThan(m.indexOf("Solution"));
  });
  it("calls the list Practice, says what each button does, and has one primary button", () => {
    expect(m).toContain("Practice</button>");
    expect(m).not.toContain("All challenges");
    expect(m).not.toContain("Arena");
    for (const w of ["Check answer", "lab</button>", "Show a hint", "Attempts: 0"]) expect(m).toContain(w);
    expect(m.match(/k-btn-primary/g)).toHaveLength(1);
  });
  it("labels every answer field", () => {
    const fields = fieldsFor(c);
    expect(fields.length).toBeGreaterThan(0);
    for (const f of fields) expect(m).toContain(`for="f-${f.key}"`);
  });
  it("shows no result before the first check", () => {
    expect(m).not.toContain('aria-label="Result"');
  });
  it("shows the result right under the answer and before the hints", () => {
    const r = page(c, { verdict: failing(c), attempts: 1 });
    expect(r.indexOf("Your answer")).toBeLessThan(r.indexOf('aria-label="Result"'));
    expect(r.indexOf('aria-label="Result"')).toBeLessThan(r.indexOf("Hints"));
    expect(r).toContain("Not yet.");
    expect(r).toContain("Expected");
    expect(r).toContain("Your answer gave");
    const ok = page(c, { verdict: evaluate(c, c.reference, CHECKERS), passed: true, attempts: 1 });
    expect(ok).toContain("Passed.");
  });
  it("folds hidden cases into one line instead of empty panels", () => {
    const h = page(hiddenOne);
    expect(h).toMatch(/\d+ hidden cases?\. Your answer is also tried on (it|them)\./);
    expect(h).not.toContain("Not shown.");
  });
  it("keeps the solution locked until it is earned, and counts hints", () => {
    expect(m).toContain("Locked");
    expect(m).not.toContain(c.solution.slice(0, 20).replace(/'/g, "&#x27;"));
    expect(m).toContain(`${c.hints.length} left`);
    const done = page(c, { hints: c.hints.length, passed: true, attempts: 1 });
    expect(done).toContain("None left");
    expect(done).toContain("No more hints");
    expect(done).toContain(c.solution.slice(0, 20).replace(/'/g, "&#x27;"));
  });
});
