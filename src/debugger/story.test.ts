import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { Trace } from "./trace";
import { addressLabels, callDepths, currentVisit, hotBytes, hotPc, hotReg, hoverOf, showValue, storyRows, tally, visitState, visitsOf } from "./story";

const LIST = `struct Node { int value; struct Node *next; };
struct Node *push(struct Node *head, int v) {
  struct Node *n = malloc(sizeof(struct Node));
  n->value = v;
  n->next = head;
  return n;
}
int main(void) {
  struct Node *list = NULL;
  for (int i = 1; i <= 3; i++) {
    list = push(list, i * 10);
  }
  struct Node *first = list;
  free(first);
  print_int(list->value);
  return 0;
}`;

const ONE_LINE = `int main(void) {
  int s = 0;
  for (int i = 0; i < 4; i++) s += i;
  return s;
}`;

const FACT = `int fact(int n) {
  if (n <= 1) return 1;
  return n * fact(n - 1);
}
int main(void) {
  return fact(4);
}`;

const run = (src: string) => {
  const program = compile(src).program, t = new Trace(program);
  t.runToEnd();
  const records = t.records();
  return { t, program, records, depth: callDepths(records), lineOf: (text: string) => src.split("\n").findIndex((l) => l.includes(text)) + 1 };
};

describe("call depth", () => {
  it("is 0 in the startup code, 1 in main, and back to 0 after main returns", () => {
    const { records, depth } = run(ONE_LINE);
    expect(depth[0]).toBe(0);
    expect(Math.max(...depth)).toBe(1);
    expect(depth[records.length - 1]).toBe(0);
  });
  it("counts a call that ends in a fault as still open", () => {
    const { records, depth } = run(LIST);
    expect(Math.max(...depth)).toBe(2);
    expect(records[records.length - 1].fault).not.toBeNull();
    expect(depth[records.length - 1]).toBe(1);
  });
  it("follows recursion", () => {
    const { depth } = run(FACT);
    expect(Math.max(...depth)).toBe(5);
  });
});

describe("visits to a line", () => {
  it("finds one visit per turn of a loop, and keeps the call a line makes inside its visit", () => {
    const { records, depth, lineOf } = run(LIST);
    const visits = visitsOf(records, depth, lineOf("list = push"));
    expect(visits).toHaveLength(3);
    for (const v of visits) {
      const rows = storyRows(records, depth, v);
      expect(rows.filter((r) => r.kind === "call")).toHaveLength(1);
      const call = rows.find((r) => r.kind === "call");
      expect(call && call.kind === "call" && call.func).toBe("push");
      expect(call && call.kind === "call" && call.lines).toEqual([lineOf("struct Node *push"), lineOf("return n;") + 1]);
      const covered = rows.reduce((n, r) => n + (r.kind === "call" ? r.to - r.from : 1), 0);
      expect(covered).toBe(v.to - v.from);
    }
  });

  it("starts a new visit when a loop written on one line jumps back", () => {
    const { records, depth, lineOf } = run(ONE_LINE);
    const line = lineOf("for (int i");
    const visits = visitsOf(records, depth, line);
    expect(visits.length).toBeGreaterThanOrEqual(4);
    expect(visits.reduce((n, v) => n + v.to - v.from, 0)).toBe(records.filter((r) => r.line === line).length);
    for (let i = 1; i < visits.length; i++) expect(visits[i].from).toBeGreaterThanOrEqual(visits[i - 1].to);
  });

  it("has no visits for a line that holds no code", () => {
    const { records, depth, lineOf } = run(LIST);
    expect(visitsOf(records, depth, lineOf("struct Node {"))).toEqual([]);
  });

  it("keeps one visit per activation in recursion, nested inside each other, with the inner call folded into one row", () => {
    const { records, depth, lineOf } = run(FACT);
    const visits = visitsOf(records, depth, lineOf("return n * fact"));
    expect(visits).toHaveLength(3);
    expect(visits[1].from).toBeGreaterThan(visits[0].from);
    expect(visits[1].to).toBeLessThan(visits[0].to);
    expect(visits[2].to).toBeLessThan(visits[1].to);
    const rows = storyRows(records, depth, visits[0]);
    expect(rows.filter((r) => r.kind === "call")).toHaveLength(1);
    expect(storyRows(records, depth, visits[2]).filter((r) => r.kind === "call")).toHaveLength(1);
  });

  it("shows the activation that is running, even after an inner one has finished", () => {
    const { records, depth, lineOf } = run(FACT);
    const list = visitsOf(records, depth, lineOf("return n * fact"));
    expect(currentVisit(list, list[2].from + 1)).toBe(2);
    expect(currentVisit(list, list[2].to)).toBe(1);
    expect(currentVisit(list, list[1].to)).toBe(0);
    expect(currentVisit(list, list[0].to)).toBe(0);
  });
});

describe("where a visit stands", () => {
  it("is done, running or later, and the current visit is the last one that has started", () => {
    const { records, depth, lineOf } = run(LIST);
    const list = visitsOf(records, depth, lineOf("list = push"));
    const [a, b] = list;
    expect(visitState(a, a.from)).toBe("later");
    expect(visitState(a, a.from + 1)).toBe("running");
    expect(visitState(a, a.to)).toBe("done");
    expect(currentVisit(list, 0)).toBe(0);
    expect(currentVisit(list, a.to)).toBe(0);
    expect(currentVisit(list, b.from + 1)).toBe(1);
    expect(currentVisit([], 5)).toBe(-1);
  });

  it("counts only the steps that have run", () => {
    const { records, depth, lineOf } = run(LIST);
    const v = visitsOf(records, depth, lineOf("list = push"))[0];
    const rows = storyRows(records, depth, v);
    expect(tally(records, rows, v.from)).toEqual({ own: 0, inCalls: 0, loads: 0, stores: 0, regWrites: 0 });
    const all = tally(records, rows, v.to);
    expect(all.own).toBe(rows.filter((r) => r.kind === "step").length);
    expect(all.inCalls).toBeGreaterThan(0);
    expect(all.stores).toBeGreaterThan(0);
    expect(all.loads).toBeGreaterThan(0);
    const half = tally(records, rows, v.from + 3);
    expect(half.own).toBeLessThan(all.own);
  });
});

describe("names for the addresses a line touched", () => {
  it("names the heap block and the field, and the local, as they were at that moment", () => {
    const { t, program, records, depth, lineOf } = run(LIST);
    const at = (line: number) => visitsOf(records, depth, line)[0];
    const labelsOf = (line: number) => {
      const v = at(line);
      const idx = Array.from({ length: v.to - v.from }, (_, k) => v.from + k).filter((i) => records[i].mem);
      const names = addressLabels(records, idx, t.machine, program.debug);
      return idx.map((i) => names.get(i));
    };
    expect(labelsOf(lineOf("n->value = v"))).toContain("heap #1");
    expect(labelsOf(lineOf("n->next = head"))).toContain("heap #1 +4");
    expect(labelsOf(lineOf("struct Node *n = malloc"))).toContain("n");
  });

  it("gives hex and region for an address with no name", () => {
    const { t, program, records } = run(LIST);
    const i = records.findIndex((r) => r.mem && r.mem.addr >= 0x70000);
    const names = addressLabels(records, [i], t.machine, undefined);
    expect(names.get(i)).toMatch(/^0x0007[0-9a-f]{4} \(stack\)$/);
    expect(addressLabels(records, [i], t.machine, program.debug).get(i)).toBeTruthy();
  });
});

describe("what hovering marks", () => {
  it("marks a register, an instruction and overlapping bytes only", () => {
    const { records } = run(LIST);
    const r = records.find((x) => x.mem && x.reg === null)!;
    const h = hoverOf(r);
    expect(hotPc(h, r.pc)).toBe(true);
    expect(hotPc(h, r.pc + 4)).toBe(false);
    expect(hotBytes(h, r.mem!.addr - 3, 4)).toBe(true);
    expect(hotBytes(h, r.mem!.addr + r.mem!.size, 4)).toBe(false);
    expect(hotBytes(h, r.mem!.addr - 4, 4)).toBe(false);
    expect(hotBytes(null, 0, 4)).toBe(false);
    const w = records.find((x) => x.reg)!;
    expect(hotReg(hoverOf(w), w.reg!.reg)).toBe(true);
    expect(hotReg(hoverOf(w), w.reg!.reg + 1)).toBe(false);
  });
});

describe("showValue", () => {
  it("shows signed numbers and puts an address beside a number that could be one", () => {
    expect(showValue(0xffffffff)).toBe("-1");
    expect(showValue(10)).toBe("10");
    expect(showValue(0x00020010)).toBe("131088 (0x00020010)");
    expect(showValue(200, 1)).toBe("-56");
    expect(showValue(65, 1)).toBe("65");
  });
});
