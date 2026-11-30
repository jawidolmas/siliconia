import { describe, expect, it } from "vitest";
import { CATALOG } from "../challenges/catalog";
import { CHECKERS } from "../challenges/checkers";
import { evaluate } from "../challenges";
import { caseView, fieldsFor, statusOf, toSubmission, verdictSummary } from "./forms";

const byId = (id: string) => CATALOG.find((c) => c.id === id)!;

describe("fieldsFor", () => {
  it("predict: one field per asked register", () => {
    expect(fieldsFor(byId("predict-sum-loop")).map((f) => f.label)).toEqual(["x1", "x2"]);
  });
  it("find-bug: a select with every fault", () => {
    const [f] = fieldsFor(byId("find-bug-which-signal"));
    expect(f.kind).toBe("select");
    expect(f.options!.map((o) => o.value)).toEqual(["", "none", "regwrite-stuck-low", "alusrc-stuck-low"]);
  });
  it("cache: only the settings the learner may choose", () => {
    expect(fieldsFor(byId("cache-fit-two-blocks")).map((f) => f.key)).toEqual(["size", "ways"]);
  });
});

describe("toSubmission + checkers: what the form sends is understood by the checker", () => {
  const typed: Record<string, Record<string, string>> = {
    "predict-sum-loop": { "reg:1": " 10 ", "reg:2": "0x0" },
    "find-bug-which-signal": { fault: "alusrc-stuck-low" },
    "cache-fit-two-blocks": { size: "128", ways: "2" },
  };
  for (const c of CATALOG) {
    it(`${c.id}: correct typed answer passes`, () => {
      expect(evaluate(c, toSubmission(c, typed[c.id]), CHECKERS).passed).toBe(true);
    });
  }
  it("leaves empty fields out, so the checker reports what is missing", () => {
    const c = byId("predict-sum-loop");
    const v = evaluate(c, toSubmission(c, { "reg:1": "10", "reg:2": "  " }), CHECKERS);
    expect(v.cases[0].detail?.note).toBe("Missing x2.");
  });
  it("find-bug with nothing chosen gives a readable error", () => {
    const c = byId("find-bug-which-signal");
    expect(evaluate(c, toSubmission(c, { fault: "" }), CHECKERS).error).toMatch(/Choose one fault/);
  });
  it("cache: empty settings are omitted", () => {
    expect(toSubmission(byId("cache-fit-two-blocks"), { size: "128", ways: "" })).toEqual({ size: "128" });
  });
});

describe("caseView", () => {
  it("shows the program for a public predict case", () => {
    const c = byId("predict-sum-loop");
    expect(caseView(c, c.cases[0])!.code).toContain("loop: add x1, x1, x2");
  });
  it("shows the observed registers for find-bug", () => {
    const c = byId("find-bug-which-signal");
    expect(caseView(c, c.cases[0])!.facts[0]).toBe("Final values on the faulty CPU: x1 = 4, x2 = 0, x3 = 0.");
  });
  it("states goal, budget and free settings for the cache challenge", () => {
    const c = byId("cache-fit-two-blocks");
    const facts = caseView(c, c.cases[0])!.facts.join(" ");
    expect(facts).toMatch(/at least 6 hits/);
    expect(facts).toMatch(/128 B/);
    expect(facts).toMatch(/size, ways/);
    expect(facts).toMatch(/block size 16 B/);
  });
  it("never reveals a hidden case", () => {
    for (const c of CATALOG) for (const k of c.cases.filter((x) => x.visibility === "hidden")) expect(caseView(c, k)).toBeNull();
  });
});

describe("summaries", () => {
  it("describes a verdict in words, not only colour", () => {
    const c = byId("cache-fit-two-blocks");
    expect(verdictSummary(evaluate(c, { size: 128, ways: 2 }, CHECKERS))).toBe("Passed. 1 of 1 visible and 1 of 1 hidden cases passed.");
    expect(verdictSummary(evaluate(c, { size: 128, ways: 1 }, CHECKERS))).toBe("Not yet. 0 of 1 visible and 0 of 1 hidden cases passed.");
  });
  it("statusOf", () => {
    expect([statusOf(0, false), statusOf(2, false), statusOf(1, true)]).toEqual(["new", "tried", "passed"]);
  });
});
