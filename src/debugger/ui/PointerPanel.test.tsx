import { renderToStaticMarkup as html } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { compile } from "../cc";
import { DebugSession } from "../session";
import { select } from "../select";
import { PointerPanel } from "./PointerPanel";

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
const panel = (s: DebugSession, picked = null as ReturnType<typeof select> | null) =>
  html(<PointerPanel session={s} picked={picked} touched={() => false} hover={null} onPick={() => {}} />);
const count = (m: string, re: RegExp) => (m.match(re) ?? []).length;

describe("PointerPanel", () => {
  it("before anything has run, draws only main's frame and no heap", () => {
    const s = session(), m = panel(s);
    expect(m).toContain("Pointer diagram");
    expect(m).toContain("main()");
    expect(m).toContain("running");
    expect(count(m, /class="dbg-pd-box/g)).toBe(1);
  });

  it("at the end of the run shows the freed block, the dangling pointers and the chain, in words as well as colour", () => {
    const s = session();
    s.seek(s.length);
    const m = panel(s);
    expect(count(m, /class="dbg-pd-box[^"]*dbg-pd-freed/g)).toBe(1);
    expect(m).toContain("list, points to heap block #3, freed at line 14: dangling");
    expect(m).toContain("first, points to heap block #3, freed at line 14: dangling");
    expect(m).toContain("heap #2.next points to heap block #1");
    expect(m).toContain("#3 freed");
    expect(m).toContain("dbg-pd-path-bad");
    expect(m).toContain("NULL");
    expect(m).toContain("struct Node · freed");
    expect(m).toContain("heap #3, 8 bytes, struct Node · freed");
    expect(count(m, /<marker /g)).toBe(2);
  });

  it("every row of the diagram can be reached and used from the keyboard", () => {
    const s = session();
    s.seek(s.length);
    const m = panel(s);
    expect(count(m, /role="button" tabindex="0"/g)).toBeGreaterThan(8);
    expect(m).not.toContain("aria-hidden=\"true\" tabindex");
  });

  it("marks the row of the object being followed", () => {
    const s = session();
    s.seek(s.length);
    const mach = s.trace.machine, rs = s.trace.records();
    const addr = mach.variables(0).find((v) => v.info.name === "list")!.addr;
    const m = panel(s, select(mach, rs, s.trace.position, "list", addr, undefined, 4));
    expect(count(m, /dbg-pd-sel/g)).toBe(1);
  });

  it("follows the timeline: going back to before the free draws the same block as live", () => {
    const s = session();
    s.seek(s.length);
    const end = panel(s);
    s.seek(s.start + 40);
    const early = panel(s);
    expect(early).not.toEqual(end);
    expect(early).not.toContain("dbg-pd-freed");
  });
});
