import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { DebugSession } from "./session";
import { MARK_PRIORITY, bucketMarks, depthAt, depthSteps, marks, neighbour, positionAt, sliderMove, type Mark } from "./timeline";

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

const FACT = `int fact(int n) {
  if (n <= 1) return 1;
  return n * fact(n - 1);
}
int main(void) {
  return fact(3);
}`;

const full = (src: string) => {
  const s = new DebugSession(compile(src).program);
  s.recordAll();
  return s;
};
const marksOf = (s: DebugSession) => marks(s.trace.records(), (pc) => s.lineAt(pc));

describe("recordAll", () => {
  it("records the whole run and comes back to the first statement of main", () => {
    const s = full(LIST);
    expect(s.trace.position).toBe(s.start);
    expect(s.length).toBeGreaterThan(s.start);
    expect(s.trace.machine.fault).toBeNull();
    expect(s.canBack).toBe(false);
    expect(s.canStep).toBe(true);
  });

  it("changes nothing about how stepping behaves: same stops, same states as a session that did not record ahead", () => {
    const a = new DebugSession(compile(LIST).program);
    const b = full(LIST);
    const seen = (s: DebugSession) => {
      const out: string[] = [];
      while (s.canStep) { out.push(`${s.line}:${s.trace.position}:${s.trace.machine.fingerprint()}`); s.nextLine(); }
      out.push(`end:${s.trace.position}:${s.trace.machine.fingerprint()}`);
      return out;
    };
    expect(seen(b)).toEqual(seen(a));
    expect(b.trace.machine.fault?.kind).toBe("use-after-free");
  });

  it("stops a loop that never ends at the trace cap, and the timeline shows it", () => {
    const s = full("int main(void) { while (1) { } return 0; }");
    expect(s.length).toBe(200_000);
    const last = marksOf(s).at(-1)!;
    expect([last.kind, last.at]).toEqual(["fault", 200_000]);
    expect(last.label).toContain("Trace cap reached");
  });
});

describe("marks", () => {
  const s = full(LIST);
  const list = marksOf(s);
  const notable = list.filter((m) => m.kind !== "call" && m.kind !== "return");

  it("lists the three allocations, the free and the fault with the lines that did them", () => {
    expect(notable.map((m) => [m.kind, m.line])).toEqual([["alloc", 3], ["alloc", 3], ["alloc", 3], ["free", 14], ["fault", 15]]);
    expect(notable.map((m) => m.label.split(":")[0])).toEqual([
      "allocate 8 bytes as block #1", "allocate 8 bytes as block #2", "allocate 8 bytes as block #3", "free block #3",
      expect.stringContaining("Use after free"),
    ]);
  });

  it("names the line each call was made from", () => {
    const calls = list.filter((m) => m.kind === "call").map((m) => [m.label, m.line]);
    expect(calls).toEqual([["call main()", null], ["call push()", 11], ["call push()", 11], ["call push()", 11]]);
  });

  it("puts every mark where the machine's state shows it", () => {
    const m = s.trace.machine;
    const state = () => ({ live: m.allocations().filter((b) => b.state === "live").length, total: m.allocations().length, fault: m.fault?.kind ?? null });
    for (const mark of notable) {
      s.seek(mark.at - 1);
      const before = state();
      s.seek(mark.at);
      const after = state();
      if (mark.kind === "alloc") expect([after.live, after.total]).toEqual([before.live + 1, before.total + 1]);
      if (mark.kind === "free") expect([after.live, after.total]).toEqual([before.live - 1, before.total]);
      if (mark.kind === "fault") expect([before.fault, after.fault]).toEqual([null, "use-after-free"]);
    }
  });

  it("counts as many allocations and frees as the allocation table says", () => {
    const t = full(`int main(void) {
  char *a = malloc(10);
  char *b = malloc(20);
  free(a);
  char *c = realloc(b, 40);
  free(c);
  return 0;
}`);
    const ms = marksOf(t);
    t.trace.runToEnd();
    const table = t.trace.machine.allocations();
    expect(ms.filter((m) => m.kind === "alloc").length).toBe(table.length);
    expect(ms.filter((m) => m.kind === "free").length).toBe(table.filter((b) => b.state === "freed").length);
    expect(ms.at(-1)!.kind).toBe("exit");
  });

  it("shows realloc as an allocation and the free of the old block in the same step", () => {
    const t = full(`int main(void) {
  char *a = malloc(8);
  a = realloc(a, 16);
  free(a);
  return 0;
}`);
    const both = marksOf(t).filter((m) => m.line === 3);
    expect(both.map((m) => m.kind)).toEqual(["alloc", "free"]);
    expect(both[0].at).toBe(both[1].at);
    expect(both.map((m) => m.label)).toEqual(["allocate 16 bytes as block #2", "free block #1"]);
  });

  it("ends a clean run with an exit mark carrying the exit code", () => {
    const t = full("int main(void) { return 7; }");
    const last = marksOf(t).at(-1)!;
    expect([last.kind, last.label, last.at]).toEqual(["exit", "exit with code 7", t.length]);
  });
});

describe("neighbour", () => {
  const s = full(LIST);
  const list = marksOf(s);

  it("walks forward through the notable marks and stops at the end", () => {
    const seen: string[] = [];
    let at = s.start;
    for (let m = neighbour(list, at, 1); m; m = neighbour(list, at, 1)) { seen.push(m.kind); at = m.at; }
    expect(seen).toEqual(["alloc", "alloc", "alloc", "free", "fault"]);
  });

  it("walks back the same way, and never lands on the mark it stands on", () => {
    const fault = list.find((m) => m.kind === "fault")!;
    expect(neighbour(list, fault.at, -1)!.kind).toBe("free");
    expect(neighbour(list, fault.at, 1)).toBeNull();
    expect(neighbour(list, s.start, -1)).toBeNull();
  });

  it("skips calls and returns unless asked for them", () => {
    expect(neighbour(list, s.start, 1)!.kind).toBe("alloc");
    expect(neighbour(list, s.start, 1, new Set(["call"]))!.kind).toBe("call");
  });
});

describe("bucketMarks", () => {
  const mk = (kind: Mark["kind"], at: number): Mark => ({ kind, at, line: null, label: kind });

  it("merges marks of one kind in one slot into the first, and says how many it stands for", () => {
    const b = bucketMarks([mk("alloc", 11), mk("alloc", 12), mk("alloc", 13), mk("alloc", 90)], 10, 110, 10);
    expect(b.map((x) => [x.lead.at, x.count])).toEqual([[11, 3], [90, 1]]);
  });

  it("never merges marks of different kinds: a free next to its fault stays two marks", () => {
    const b = bucketMarks([mk("free", 238), mk("fault", 240)], 6, 240, 48);
    expect(b.map((x) => x.lead.kind)).toEqual(["free", "fault"]);
  });

  it("never makes more slots than asked for per kind, and counts every mark once", () => {
    const many = Array.from({ length: 500 }, (_, i) => mk("alloc", 11 + i));
    const b = bucketMarks(many, 10, 510, 40);
    expect(b.length).toBe(40);
    expect(b.reduce((n, x) => n + x.count, 0)).toBe(500);
    expect(b.at(-1)!.lead.at).toBeGreaterThanOrEqual(498);
  });

  it("leaves out marks at or before the start and after the end", () => {
    expect(bucketMarks([mk("alloc", 10), mk("alloc", 11), mk("alloc", 120)], 10, 110, 10).map((x) => x.lead.at)).toEqual([11]);
  });

  it("keeps the earlier of two marks of the same kind in a slot, whatever order they come in", () => {
    expect(bucketMarks([mk("alloc", 15), mk("alloc", 14)], 10, 110, 1)[0].lead.at).toBe(15);
    expect(bucketMarks([mk("alloc", 14), mk("alloc", 15)], 10, 110, 1)[0].lead.at).toBe(14);
  });

  it("puts close neighbours on alternate rows and leaves distant ones on the first", () => {
    const rows = (list: Mark[]) => bucketMarks(list, 0, 1000, 48).map((x) => x.row);
    expect(rows([mk("alloc", 100), mk("free", 110), mk("fault", 120)])).toEqual([0, 1, 0]);
    expect(rows([mk("alloc", 100), mk("free", 500), mk("fault", 900)])).toEqual([0, 0, 0]);
  });

  it("ranks a fault above everything else", () => {
    expect(MARK_PRIORITY[0]).toBe("fault");
  });
});

describe("depth over the run", () => {
  const s = full(FACT);
  const pts = depthSteps(s.trace.records());

  it("climbs one frame per call and falls back to none, with the recursion visible as a peak", () => {
    expect(pts.map((p) => p.depth)).toEqual([0, 1, 2, 3, 4, 3, 2, 1, 0]);
    expect(Math.max(...pts.map((p) => p.depth))).toBe(4);
  });

  it("agrees with the machine's own frame list at every position", () => {
    for (let n = 0; n <= s.length; n++) {
      s.trace.seek(n);
      expect(depthAt(pts, n)).toBe(s.trace.machine.frames().length);
    }
  });
});

describe("strip keys and pointer", () => {
  it("maps the keys the strip answers to, and nothing else", () => {
    expect([["ArrowRight", false], ["ArrowRight", true], ["ArrowLeft", false], ["ArrowLeft", true], ["Home", false], ["End", false], ["PageDown", false], ["PageUp", false], ["a", false], [" ", false]]
      .map(([k, s]) => sliderMove(k as string, s as boolean))).toEqual(["instruction+", "line+", "instruction-", "line-", "start", "end", "event+", "event-", null, null]);
  });

  it("turns a pointer fraction into a position, rounded, and clamps outside the strip", () => {
    expect([positionAt(0, 6, 240), positionAt(1, 6, 240), positionAt(0.5, 6, 240), positionAt(-3, 6, 240), positionAt(9, 6, 240), positionAt(NaN, 6, 240), positionAt(0.3333, 0, 10)]).toEqual([6, 240, 123, 6, 240, 6, 3]);
  });
});
