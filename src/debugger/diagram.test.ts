import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { MAX_HEAP_BOXES, blockType, buildDiagram, describeTarget, isBad, layoutDiagram, type Box, type Diagram, type Row } from "./diagram";
import { array, INT, ptr, struct, defineStruct, VOID } from "./cc/types";
import { callDepths, visitsOf } from "./story";
import { Trace } from "./trace";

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

/** The diagram at the state after `n` steps (the end of the run when omitted). */
const at = (src: string, n?: number) => {
  const program = compile(src).program, t = new Trace(program);
  t.runToEnd();
  if (n !== undefined) t.seek(n);
  const m = t.machine;
  return { t, m, program, d: buildDiagram(m, program.debug, (pc) => program.srcLines[(pc - 0x1000) >> 2] ?? null) };
};
const row = (d: Diagram, id: string): Row => d.boxes.flatMap((b) => b.rows).find((r) => r.id === id)!;
const box = (d: Diagram, id: string): Box => d.boxes.find((b) => b.id === id)!;
/** The state just after the line that holds `text` has run (its first visit, calls included). */
const after = (src: string, text: string, nth = 0) => {
  const line = src.split("\n").findIndex((l) => l.includes(text)) + 1;
  const { t } = at(src);
  const records = t.records();
  return visitsOf(records, callDepths(records), line)[nth].to;
};

describe("a linked list that has just had its head freed", () => {
  const { d, m } = at(LIST);
  it("draws main on the left with list and first pointing at the freed head block, in red", () => {
    const list = row(d, "f0:list"), first = row(d, "f0:first");
    expect(list.ptr!.target).toEqual({ kind: "heap", block: 2, offset: 0, freed: true });
    expect(first.ptr!.target).toEqual(list.ptr!.target);
    expect(isBad(list.ptr!.target)).toBe(true);
    expect(box(d, "frame0").current).toBe(true);
    expect(box(d, "frame0").note).toBe("running");
  });

  it("draws the blocks on the right as nodes, typed from the pointers that lead to them, with their next pointers followed", () => {
    for (const i of [0, 1, 2]) {
      const b = box(d, `heap${i}`);
      expect(b.note).toContain("struct Node");
      expect(b.rows.map((r) => r.label)).toEqual([".value", ".next"]);
    }
    expect(box(d, "heap2").freed).toBe(true);
    expect(box(d, "heap2").note).toBe("struct Node · freed");
    expect(row(d, "h2.next").ptr!.target).toEqual({ kind: "heap", block: 1, offset: 0, freed: false });
    expect(row(d, "h1.next").ptr!.target).toEqual({ kind: "heap", block: 0, offset: 0, freed: false });
    expect(row(d, "h0.next").ptr!.target).toEqual({ kind: "null" });
  });

  it("shows the values of the fields and not only the arrows", () => {
    expect(row(d, "h2.value").text).toBe("30");
    expect(row(d, "h0.value").text).toBe("10");
  });

  it("says each arrow in words for the screen reader", () => {
    const blocks = m.allocations();
    expect(describeTarget(row(d, "f0:list").ptr!.target, blocks)).toMatch(/^heap block #3, freed at line 14: dangling$/);
    expect(describeTarget({ kind: "null" }, blocks)).toBe("NULL");
    expect(describeTarget({ kind: "slot", row: "f0:x" }, blocks)).toBe("the variable x");
  });
});

describe("pointers of other kinds", () => {
  it("points at another variable", () => {
    const src = `int main(void) {\n  int x = 4;\n  int *p = &x;\n  return *p;\n}`;
    const { d } = at(src, after(src, "int *p = &x"));
    expect(row(d, "f0:p").ptr!.target).toEqual({ kind: "slot", row: "f0:x" });
  });

  it("points at a struct variable as a whole, and at one of its fields", () => {
    const src = `struct P { int a; int b; };\nint main(void) {\n  struct P s;\n  s.a = 1;\n  s.b = 2;\n  struct P *w = &s;\n  int *f = &s.b;\n  return 0;\n}`;
    const { d } = at(src, after(src, "int *f = &s.b"));
    expect(row(d, "f0:w").ptr!.target).toEqual({ kind: "slot", row: "f0:s" });
    expect(row(d, "f0:f").ptr!.target).toEqual({ kind: "slot", row: "f0:s.b" });
  });

  it("marks a pointer to a variable of a function that has returned as dangling", () => {
    const src = `int *f(void) {\n  int a = 1;\n  return &a;\n}\nint main(void) {\n  int *p = f();\n  return 0;\n}`;
    const { d } = at(src, after(src, "int *p = f()"));
    expect(row(d, "f0:p").ptr!.target).toEqual({ kind: "dead-stack" });
    expect(isBad(row(d, "f0:p").ptr!.target)).toBe(true);
  });

  it("points at a string literal and shows its text", () => {
    const src = `int main(void) {\n  char *s = "hello";\n  return 0;\n}`;
    const { d } = at(src, after(src, 'char *s = "hello"'));
    const t = row(d, "f0:s").ptr!.target;
    expect(t.kind).toBe("string");
    expect(t.kind === "string" && t.text).toBe("hello");
    expect(d.boxes.filter((b) => b.kind === "string")).toHaveLength(1);
    expect(isBad(t)).toBe(false);
  });

  it("shows NULL, an address in the null page, and an address in the code, all as bad", () => {
    const src = `int main(void) {\n  int *a = NULL;\n  int *b = (int *)8;\n  int *c = (int *)4096;\n  return 0;\n}`;
    const { d } = at(src, after(src, "int *c ="));
    expect(row(d, "f0:a").ptr!.target).toEqual({ kind: "null" });
    expect(row(d, "f0:b").ptr!.target).toEqual({ kind: "invalid", why: "inside the null page" });
    const c = row(d, "f0:c").ptr!.target;
    expect(c.kind).toBe("invalid");
    expect(isBad(c)).toBe(true);
  });

  it("draws the elements of an array of pointers and of a global", () => {
    const src = `int g = 5;\nint main(void) {\n  int x = 1;\n  int *a[2];\n  a[0] = &x;\n  a[1] = &g;\n  return 0;\n}`;
    const { d } = at(src, after(src, "a[1] = &g"));
    expect(row(d, "f0:a[0]").ptr!.target).toEqual({ kind: "slot", row: "f0:x" });
    expect(row(d, "f0:a[1]").ptr!.target).toEqual({ kind: "slot", row: "g:g" });
    expect(box(d, "globals").rows.map((r) => r.label)).toEqual(["g"]);
  });
});

describe("heap blocks without a type", () => {
  it("shows a block behind a void pointer as raw words, and a block nothing points to as alone", () => {
    const src = `int main(void) {\n  void *v = malloc(8);\n  malloc(8);\n  return 0;\n}`;
    const { d } = at(src, after(src, "  malloc(8);"));
    const b0 = box(d, "heap0"), b1 = box(d, "heap1");
    expect(b0.note).toBe("8 B, untyped");
    expect(b1.note).toBe("8 B, no pointer");
    expect(b0.rows.map((r) => r.label)).toEqual(["+0", "+4"]);
    expect(b0.alone).toBe(false);
    expect(b1.alone).toBe(true);
  });

  it("leaves out freed blocks that nothing points to, and counts them", () => {
    const src = `int main(void) {\n  int *a = malloc(4);\n  free(a);\n  a = NULL;\n  return 0;\n}`;
    const { d } = at(src, after(src, "a = NULL"));
    expect(d.boxes.filter((b) => b.kind === "heap")).toHaveLength(0);
    expect(d.hiddenFreed).toBe(1);
  });

  it("draws an int pointer's block as an array of ints", () => {
    const src = `int main(void) {\n  int *a = malloc(16);\n  a[2] = 9;\n  return 0;\n}`;
    const { d } = at(src, after(src, "a[2] = 9"));
    expect(box(d, "heap0").rows.map((r) => r.label)).toEqual(["[0]", "[1]", "[2]", "[3]"]);
    expect(row(d, "h0[2]").text).toBe("9");
  });

  it("points into the middle of a block with the offset", () => {
    const src = `int main(void) {\n  int *a = malloc(16);\n  int *b = a + 2;\n  return 0;\n}`;
    const { d } = at(src, after(src, "int *b = a + 2"));
    expect(row(d, "f0:b").ptr!.target).toEqual({ kind: "heap", block: 0, offset: 8, freed: false });
  });

  it("limits how many blocks are drawn", () => {
    const src = `int main(void) {\n  for (int i = 0; i < 40; i++) malloc(8);\n  return 0;\n}`;
    const { d } = at(src);
    expect(d.boxes.filter((b) => b.kind === "heap")).toHaveLength(MAX_HEAP_BOXES);
    expect(d.hiddenBlocks).toBe(40 - MAX_HEAP_BOXES);
  });
});

describe("blockType", () => {
  const S = struct("S");
  defineStruct(S, [{ name: "a", type: INT }, { name: "b", type: INT }]);
  it("makes an array of what fits, a struct for one, and nothing for void", () => {
    expect(blockType(8, INT)).toEqual(array(INT, 2));
    expect(blockType(4, INT)).toEqual(INT);
    expect(blockType(2, INT)).toBeNull();
    expect(blockType(8, S)).toBe(S);
    expect(blockType(24, S)).toEqual(array(S, 3));
    expect(blockType(4, S)).toBe(S);
    expect(blockType(8, VOID)).toBeNull();
    expect(blockType(8, ptr(INT))).toEqual(array(ptr(INT), 2));
  });
});

describe("layout", () => {
  const { d, m } = at(LIST);
  const lay = layoutDiagram(d, m.allocations());

  it("puts the frames on the left and the blocks on the right, and no two boxes in a column overlap", () => {
    for (const b of lay.boxes) expect(b.x).toBe(b.side === "left" ? 8 : lay.boxes.find((x) => x.side === "right")!.x);
    for (const side of ["left", "right"] as const) {
      const col = lay.boxes.filter((b) => b.side === side);
      for (let i = 1; i < col.length; i++) expect(col[i].y).toBeGreaterThanOrEqual(col[i - 1].y + col[i - 1].h);
    }
    expect(lay.height).toBeGreaterThan(Math.max(...lay.boxes.map((b) => b.y + b.h)) - 1);
  });

  it("gives every pointer an arrow, in red when it is NULL or dangling", () => {
    const pointers = lay.boxes.flatMap((b) => b.rows).filter((r) => r.ptr);
    expect(lay.paths).toHaveLength(pointers.length);
    const bad = new Set(lay.paths.filter((p) => p.bad).map((p) => p.from));
    expect(bad.has("f0:list")).toBe(true);
    expect(bad.has("f0:first")).toBe(true);
    expect(bad.has("h0.next")).toBe(true);
    expect(bad.has("h1.next")).toBe(false);
    for (const p of lay.paths) expect(p.d).not.toMatch(/NaN|undefined/);
  });

  it("fades the arrows that start inside freed memory", () => {
    expect(lay.paths.find((p) => p.from === "h2.next")!.faded).toBe(true);
    expect(lay.paths.find((p) => p.from === "h1.next")!.faded).toBe(false);
  });

  it("says each arrow in words", () => {
    expect(lay.paths.find((p) => p.from === "h1.next")!.sentence).toBe("heap #2.next points to heap block #1");
  });
});
