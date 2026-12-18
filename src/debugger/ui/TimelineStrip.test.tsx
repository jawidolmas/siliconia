import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compile } from "../cc";
import { DebugSession } from "../session";
import { depthSteps } from "../timeline";
import { TimelineStrip, depthShape } from "./TimelineStrip";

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

const session = () => { const s = new DebugSession(compile(LIST).program); s.recordAll(); return s; };
const count = (m: string, re: RegExp) => (m.match(re) ?? []).length;

describe("TimelineStrip", () => {
  it("is a slider over the whole run, starting at the first statement of main", () => {
    const s = session();
    const m = html(<TimelineStrip session={s} />);
    expect(m).toContain('role="slider"');
    expect(m).toContain(`aria-valuemin="${s.start}"`);
    expect(m).toContain(`aria-valuemax="${s.length}"`);
    expect(m).toContain(`aria-valuenow="${s.start}"`);
    expect(m).toContain(`aria-valuetext="Instruction 0 of ${s.length - s.start}"`);
    expect(m.match(/tabindex="0"/g)).toHaveLength(1);
  });

  it("has a marker for each of the three allocations, the free and the fault, each with a shape and the line", () => {
    const m = html(<TimelineStrip session={session()} />);
    expect(count(m, /class="dbg-mk dbg-mk-alloc[ "]/g)).toBe(3);
    expect(count(m, /class="dbg-mk dbg-mk-free[ "]/g)).toBe(1);
    expect(count(m, /class="dbg-mk dbg-mk-fault[ "]/g)).toBe(1);
    expect(m).toContain("allocate 8 bytes as block #1, line 3");
    expect(m).toContain("free block #3, line 14");
    expect(m).toMatch(/Use after free[^"]*, line 15/);
    for (const g of ["▲", "▼", "✕"]) expect(m).toContain(`aria-hidden="true">${g}<`);
    expect(count(m, /dbg-mk-low/g)).toBeGreaterThan(0);
  });

  it("says where the run is, in instructions, line and frames, and who made the marks", () => {
    const s = session();
    expect(html(<TimelineStrip session={s} />)).toContain("Instruction 0 of 234, line 9, 1 frame");
    expect(html(<TimelineStrip session={s} />)).toContain("Derived");
    s.nextLine(); s.nextLine();
    expect(html(<TimelineStrip session={s} />)).toMatch(/Instruction \d+ of 234, line \d+, \d+ frames?/);
  });

  it("puts the playhead where the position is", () => {
    const s = session();
    const head = () => html(<TimelineStrip session={s} />).match(/class="dbg-head" style="left:([\d.]+)%"/)![1];
    expect(head()).toBe("0.000");
    s.seek(s.start + 117);
    expect(head()).toBe("50.000");
    s.seek(s.length);
    expect(head()).toBe("100.000");
  });

  it("disables Previous event at the start and Next event at the end", () => {
    const s = session();
    const at = (m: string, label: string) => m.match(new RegExp(`<button[^>]*>${label}</button>`))![0];
    const first = html(<TimelineStrip session={s} />);
    expect(at(first, "◀ Previous event")).toContain("disabled");
    expect(at(first, "Next event ▶")).not.toContain("disabled");
    s.seek(s.length);
    const last = html(<TimelineStrip session={s} />);
    expect(at(last, "Next event ▶")).toContain("disabled");
    expect(at(last, "◀ Previous event")).not.toContain("disabled");
  });
});

describe("depthShape", () => {
  const s = new DebugSession(compile(`int f(int n) { if (n <= 1) return 1; return n * f(n - 1); }
int main(void) { return f(3); }`).program);
  s.recordAll();
  const pts = depthSteps(s.trace.records());

  it("starts and ends on the floor of the box and keeps every point inside it", () => {
    const shape = depthShape(pts, s.start, s.length).split(" ").map((p) => p.split(",").map(Number));
    expect(shape[0]).toEqual([0, 20]);
    expect(shape.at(-1)).toEqual([100, 20]);
    for (const [x, y] of shape) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(100); expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(20); }
  });

  it("reaches its highest point where the recursion is deepest", () => {
    const ys = depthShape(pts, s.start, s.length).split(" ").map((p) => Number(p.split(",")[1])).slice(1, -1);
    expect(Math.min(...ys)).toBe(2); // the deepest point sits at the top margin of the box, never off it
  });
});
