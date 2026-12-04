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
    expect(f.options!.map((o) => o.value)).toEqual([
      "", "none", "regwrite-stuck-low", "alusrc-stuck-low", "memwrite-stuck-low", "memtoreg-stuck-low", "branch-inverted", "alu-sub-as-add",
    ]);
  });
  it("cache: only the settings the learner may choose", () => {
    expect(fieldsFor(byId("cache-fit-two-blocks")).map((f) => f.key)).toEqual(["size", "ways"]);
    expect(fieldsFor(byId("cache-stride-array")).map((f) => f.key)).toEqual(["block"]);
    expect(fieldsFor(byId("cache-write-policy")).map((f) => f.key)).toEqual(["write", "allocate"]);
  });
  it("cache: write settings are selects with a placeholder first", () => {
    const [w, a] = fieldsFor(byId("cache-write-policy"));
    expect([w.kind, a.kind]).toEqual(["select", "select"]);
    expect(w.options!.map((o) => o.value)).toEqual(["", "back", "through"]);
    expect(a.options!.map((o) => o.value)).toEqual(["", "write-allocate", "no-write-allocate"]);
  });
});

describe("toSubmission + checkers: what the form sends is understood by the checker", () => {
  const typed: Record<string, Record<string, string>> = {
    "predict-sum-loop": { "reg:1": " 10 ", "reg:2": "0x0" },
    "find-bug-which-signal": { fault: "alusrc-stuck-low" },
    "find-bug-regwrite": { fault: "regwrite-stuck-low" },
    "find-bug-memwrite": { fault: "memwrite-stuck-low" },
    "find-bug-memtoreg": { fault: "memtoreg-stuck-low" },
    "find-bug-branch-inverted": { fault: "branch-inverted" },
    "find-bug-alu-op": { fault: "alu-sub-as-add" },
    "cache-stride-array": { block: "16" },
    "cache-minimize-amat": { size: "128", ways: "4" },
    "cache-kill-conflicts": { ways: "2" },
    "cache-policy-lru-vs-fifo": { policy: "lru" },
    "cache-write-policy": { write: "back", allocate: "write-allocate" },
    "cache-fit-two-blocks": { size: "128", ways: "2" },
    "predict-twos-complement": { "reg:2": "0x7fffffff", "reg:3": "0", "reg:5": "-5" },
    "predict-signed-vs-unsigned": { "reg:3": "1", "reg:4": "0", "reg:5": "0", "reg:6": "1" },
    "predict-shifts": { "reg:2": "-4", "reg:3": "15", "reg:4": "-32", "reg:6": "160" },
    "predict-x0": { "reg:0": "0", "reg:2": "5", "reg:3": "0" },
    "predict-memory-roundtrip": { "reg:3": "7", "reg:4": "42", "reg:5": "49", "mem:0": "42", "mem:1": "7" },
    "predict-array-fill": { "reg:1": "16", "reg:2": "9", "mem:0": "1", "mem:1": "3", "mem:2": "5", "mem:3": "7" },
    "predict-branch-count": { "reg:1": "4", "reg:2": "-2" },
    "predict-jal-link": { "reg:1": "4", "reg:2": "0", "reg:3": "12", "reg:4": "0", "reg:5": "1" },
    "predict-faulty-cpu": { "reg:1": "0", "reg:2": "0", "reg:3": "0", "mem:0": "0" },
    "cache-predict-hits": { "count:hits": "2", "count:misses": "6" },
    "cache-address-split": { "split:1:tag": "0xD1", "split:1:index": "1", "split:1:offset": "7", "split:3:tag": "0x786", "split:3:index": "0", "split:3:offset": "9" },
    "cache-classify-misses": { "count:hits": "1", "count:compulsory": "7", "count:conflict": "3", "count:capacity": "1" },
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
  it("numbers the reads and describes the cache for predict-cache", () => {
    const c = byId("cache-address-split");
    const v = caseView(c, c.cases[0])!;
    expect(v.code).toContain(" 1. R 0x1A37");
    expect(v.facts[0]).toBe("Cache: 64 B, 2-way, 16 B blocks, LRU. Addresses are 16 bits.");
  });
  it("gives one field per asked item for predict-cache", () => {
    expect(fieldsFor(byId("cache-address-split")).map((f) => f.key)).toEqual([
      "split:1:tag", "split:1:index", "split:1:offset", "split:3:tag", "split:3:index", "split:3:offset"]);
    expect(fieldsFor(byId("cache-classify-misses")).map((f) => f.label)).toEqual(["Hits", "Compulsory misses", "Conflict misses", "Capacity misses"]);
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