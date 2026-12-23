import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { alignOf, sizeOf, struct, defineStruct, CHAR, INT, array } from "./cc/types";
import { Trace } from "./trace";

const runC = (src: string) => {
  const t = new Trace(compile(src).program);
  t.runToEnd();
  return t;
};
const out = (src: string) => {
  const m = runC(src).machine;
  expect(m.fault, m.fault?.message).toBeNull();
  return m.out;
};
const message = (src: string): string => {
  try { compile(src); } catch (e) { return (e as Error).message; }
  throw new Error("expected a compile error");
};
const P = "struct P { int x; int y; };\n";

describe("struct layout", () => {
  it("pads members to their alignment", () => {
    const s = struct("S");
    defineStruct(s, [{ name: "a", type: CHAR }, { name: "b", type: INT }, { name: "c", type: array(CHAR, 3) }]);
    expect(s.fields.map((f) => f.offset)).toEqual([0, 4, 8]);
    expect([sizeOf(s), alignOf(s)]).toEqual([12, 4]);
  });
});

describe("structs in compiled C", () => {
  it("zeroes the members an initialiser leaves out", () => {
    expect(out(`${P}int main() { struct P p = {7}; print_int(p.x); print_int(p.y); return 0; }`)).toBe("70");
  });
  it("copies whole structs, through pointers too", () => {
    expect(out(`${P}int main() { struct P a = {1, 2}; struct P b; struct P *p = &b; *p = a; a.x = 9; print_int(b.x); print_int(p->y); return 0; }`)).toBe("12");
  });
  it("gives the size of a member array, not of a pointer", () => {
    expect(out("struct S { char name[10]; }; int main() { struct S s; struct S *p = &s; print_int(sizeof(p->name)); return 0; }")).toBe("10");
  });
  it("explains misuse", () => {
    expect(message(`${P}int main() { struct P p; return p.z; }`)).toContain('has no member called "z"');
    expect(message(`${P}int main() { struct P *p; return p.x; }`)).toContain("Use -> on a pointer");
    expect(message(`${P}int main() { struct P p; return p->x; }`)).toContain("needs a pointer to a struct");
    expect(message(`${P}int main() { struct P p; print_int(p); return 0; }`)).toContain("A whole struct P cannot be used here");
    expect(message(`${P}void f(struct P p) {}\nint main() { f(1); return 0; }`)).toContain("cannot be copied into struct P");
    expect(message("int main() { struct Q q; return 0; }")).toContain("not defined yet");
    expect(message("struct S { struct S inner; };\nint main() { return 0; }")).toContain("not defined yet");
    expect(message(`${P}struct R { int x; int y; };\nint main() { struct P a; struct R b; a = b; return 0; }`)).toContain("cannot be copied into struct P");
  });
});

describe("structs and memory safety", () => {
  const node = "struct N { int v; struct N *next; };\n";
  it("catches a use after free through ->", () => {
    const f = runC(`${node}int main() { struct N *n = malloc(sizeof(struct N)); free(n); return n->v; }`).machine.fault;
    expect(f?.kind).toBe("use-after-free");
  });
  it("catches a malloc that is too small for the struct", () => {
    const f = runC(`${node}int main() { struct N *n = malloc(4); n->next = NULL; return 0; }`).machine.fault;
    expect(f?.kind).toBe("heap-overflow");
  });
  it("catches a null pointer member access", () => {
    expect(runC(`${node}int main() { struct N *n = NULL; return n->v; }`).machine.fault?.kind).toBe("null-deref");
  });
  it("checks a member of an indexed struct array exactly", () => {
    expect(runC(`${P}int main() { struct P a[2]; a[100].y = 1; return 0; }`).machine.fault?.kind).toBe("array-overflow");
  });
  it("names members when describing an address", () => {
    const t = new Trace(compile(`${P}struct P g[2] = {{1, 2}, {3, 4}};\nint main() { return 0; }`).program);
    const at = t.machine.program.debug!.globals[0].at;
    expect(t.machine.describe(at + 12)?.label).toBe("g[1].y");
  });
});
