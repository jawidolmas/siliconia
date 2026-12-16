import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { Trace } from "./trace";

const runC = (src: string) => {
  const t = new Trace(compile(src).program);
  t.runToEnd();
  return t;
};
const out = (body: string, defs = "") => {
  const m = runC(`${defs}\nint main() { ${body} return 0; }`).machine;
  expect(m.fault, m.fault?.message).toBeNull();
  return m.out;
};
const message = (src: string): string => {
  try { compile(src); } catch (e) { return (e as Error).message; }
  throw new Error("expected a compile error");
};

describe("integer types", () => {
  it("have the sizes of a 32-bit machine", () => {
    expect(out("print_int(sizeof(short)); print_int(sizeof(unsigned)); print_int(sizeof(long)); print_int(sizeof(unsigned char));")).toBe("2441");
  });
  it("accept specifiers in any order and reject nonsense", () => {
    expect(out("short unsigned int a = 65535; long int b = 2; int unsigned c = 3u; print_int(a + b + c);")).toBe("65540");
    expect(message("int main() { unsigned signed x; }")).toContain("is not a type");
    expect(message("int main() { short char x; }")).toContain("is not a type");
    expect(message("int main() { unsigned void *p; }")).toContain("is not a type");
  });
  it("follow C's literal rules", () => {
    expect(out("print_int(0xffffffff > 0); print_int(-1 > 0u); print_uint(4294967295u);")).toBe("114294967295");
    expect(message("int main() { return 3000000000; }")).toContain("Add u");
  });
  it("fold unsigned constants correctly", () => {
    expect(out("print_uint(g); putchar(32); print_int(sizeof a);", "unsigned g = 0xfffffffe / 2; char a[0x80000000u >> 28];")).toBe("2147483647 8");
  });
  it("faults on unsigned division by zero", () => {
    expect(runC("int main() { unsigned x = 1; unsigned y = 0; return x / y; }").machine.fault?.kind).toBe("divide-by-zero");
  });
  it("does not mix up signed and unsigned pointers", () => {
    expect(message("int main() { unsigned x; int *p = &x; }")).toContain("point to different types");
  });
});

describe("realloc", () => {
  it("keeps the bytes and frees the old block", () => {
    const t = runC("int main() { int *a = malloc(8); a[1] = 5; int *b = realloc(a, 16); print_int(b[1]); free(b); return 0; }");
    expect(t.machine.out).toBe("5");
    expect(t.machine.allocations().map((b) => b.state)).toEqual(["freed", "freed"]);
  });
  it("catches a pointer kept from before the call", () => {
    const f = runC("int main() {\n int *a = malloc(4);\n int *b = realloc(a, 8);\n return *a; }").machine.fault;
    expect(f?.kind).toBe("use-after-free");
    expect(f?.message).toContain("freed at line 3");
  });
  it("rejects pointers it did not hand out", () => {
    expect(runC("int main() { int x; realloc(&x, 4); return 0; }").machine.fault?.kind).toBe("invalid-free");
    expect(runC("int main() { int *a = malloc(4); free(a); realloc(a, 4); return 0; }").machine.fault?.kind).toBe("double-free");
  });
  it("leaves the old block alone when it cannot grow", () => {
    const t = runC("int main() { int *a = malloc(4); *a = 3; int *b = realloc(a, 0x7fffffff); print_int(!b + *a); free(a); return 0; }");
    expect(t.machine.fault).toBeNull();
    expect(t.machine.out).toBe("4");
  });
  it("replays exactly in both directions", () => {
    const t = new Trace(compile("int main() { int *a = malloc(8); a[0] = 1; a = realloc(a, 40); a = realloc(a, 4); a = realloc(a, 0); return 0; }").program);
    const seen = [t.machine.fingerprint()];
    while (t.forward()) seen.push(t.machine.fingerprint());
    while (t.back()) expect(t.machine.fingerprint()).toBe(seen[t.position]);
    while (t.forward()) expect(t.machine.fingerprint()).toBe(seen[t.position]);
    expect(t.machine.leaks()).toEqual([]);
  });
});
