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
  it("memory: line numbers on the program, a field per value, and a line with a kind", () => {
    const predict = byId("predict-swap"), find = byId("bug-double-free");
    expect(fieldsFor(predict).map((f) => f.key)).toEqual(["first", "a", "b"]);
    expect(fieldsFor(find).map((f) => f.key)).toEqual(["line", "kind"]);
    expect(caseView(predict, predict.cases[0])).toMatchObject({ numbered: true });
    expect(caseView(find, find.cases[1])).toBeNull();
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
    "predict-pipeline-dependency-chain": { "count:stalls": "6", "count:cycles": "0xE" },
    "predict-pipeline-load-use": { "count:stalls": "1", "count:cycles": "10" },
    "predict-pipeline-branch-flush": { "count:mispredicts": "2", "count:squashed": "4", "count:cycles": "19" },
    "pipeline-pick-branch-policy": { branch: "2-bit" },
    "find-bug-pipeline-forwarding": { fault: "no-forward-memwb" },
    "predict-pointer-write": { a: "9", b: "18" },
    "predict-heap-count": { blocks: "2", bytes: "48" },
    "predict-list-sum": { first: "9", second: "4", blocks: "3" },
    "predict-swap": { first: "2", a: "7", b: "2" },
    "bug-use-after-free": { line: "5", kind: "use-after-free" },
    "bug-off-by-one": { line: "4", kind: "heap-overflow" },
    "bug-lost-block": { line: "2", kind: "leak" },
    "bug-double-free": { line: "6", kind: "double-free" },
    "bug-stack-array": { line: "5", kind: "array-overflow" },
    "bug-list-null": { line: "10", kind: "null-deref" },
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

describe("pipeline challenges in the arena", () => {
  it("predict: one field per asked count, in the order asked", () => {
    expect(fieldsFor(byId("predict-pipeline-branch-flush")).map((f) => f.label)).toEqual(["Mispredicted branches", "Squashed instructions", "Total cycles"]);
    expect(fieldsFor(byId("predict-pipeline-dependency-chain")).map((f) => f.key)).toEqual(["count:stalls", "count:cycles"]);
  });
  it("find-bug: a select with every pipeline fault, healthy first", () => {
    const [f] = fieldsFor(byId("find-bug-pipeline-forwarding"));
    expect(f.options!.map((o) => o.value)).toEqual(["", "none", "no-forward-exmem", "no-forward-memwb", "no-load-use-stall", "no-flush"]);
  });
  it("configure: only the free setting is offered, as a select", () => {
    const [f, ...rest] = fieldsFor(byId("pipeline-pick-branch-policy"));
    expect(rest).toEqual([]);
    expect([f.key, f.kind]).toEqual(["branch", "select"]);
    expect(f.options!.map((o) => o.value)).toEqual(["", "stall", "not-taken", "1-bit", "2-bit"]);
  });
  it("configure: empty settings are omitted and an unchosen select is reported by the checker", () => {
    const c = byId("pipeline-pick-branch-policy");
    expect(toSubmission(c, { branch: "" })).toEqual({});
    expect(evaluate(c, toSubmission(c, { branch: "" }), CHECKERS).cases[0].detail?.note).toBe("Choose branch.");
  });
  it("shows the program and the machine setup, and never the answer", () => {
    const c = byId("predict-pipeline-load-use");
    const v = caseView(c, c.cases[0])!;
    expect(v.code).toContain("lw   x2, 0(x0)");
    expect(v.facts.join(" ")).toMatch(/Forwarding is on\. Branch handling: predict not taken/);
    expect(JSON.stringify(v)).not.toMatch(/stalls|cycles/i);
  });
  it("find-bug shows the observed registers", () => {
    const c = byId("find-bug-pipeline-forwarding");
    expect(caseView(c, c.cases[0])!.facts[0]).toBe("Final values on the faulty pipeline: x3 = 7, x4 = 2.");
  });
  it("configure states the goal, the free setting and the fixed one", () => {
    const c = byId("pipeline-pick-branch-policy");
    expect(caseView(c, c.cases[0])!.facts).toEqual(["Goal: cycles at most 40.", "You choose: branch.", "Fixed: forwarding on."]);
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