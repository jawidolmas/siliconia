import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { ARRAY_GUARD } from "./memmap";
import { REF_C_PROGRAMS } from "./programs";
import { Trace } from "./trace";

const runC = (src: string) => {
  const t = new Trace(compile(src).program);
  t.runToEnd();
  return t;
};
const fault = (src: string) => runC(src).machine.fault;
/** Step until the machine is about to run code from `line`. */
const stopAt = (src: string, line: number) => {
  const t = new Trace(compile(src).program);
  const { srcLines } = t.machine.program;
  while (srcLines[(t.machine.pc - 0x1000) >> 2] !== line) if (!t.forward()) throw new Error(`line ${line} never ran`);
  return t;
};
const names = (t: Trace, i: number) => t.machine.variables(i).map((v) => v.info.name);

describe("variable information", () => {
  const src = [
    "int total = 3;", // 1
    "int twice(int n) {", // 2
    "  int r = n * 2;", // 3
    "  return r;", // 4
    "}", // 5
    "int main() {", // 6
    "  int a[3] = {1, 2, 3};", // 7
    "  { int inner = 4; total += inner; }", // 8
    "  int x = twice(a[1]);", // 9
    "  return x;", // 10
    "}",
  ].join("\n");

  it("lists the live frames and the variables in scope in each", () => {
    const t = stopAt(src, 4);
    expect(t.machine.frames().map((f) => f.func)).toEqual(["main", "twice"]);
    expect(names(t, 0)).toEqual(["a"]);
    expect(names(t, 1)).toEqual(["n", "r"]);
  });

  it("drops a variable when its block ends", () => {
    expect(names(stopAt(src, 9), 0)).toEqual(["a"]);
  });

  it("names globals, array elements, parameters and saved registers", () => {
    const t = stopAt(src, 4);
    const m = t.machine;
    const [a] = m.variables(0);
    const [n] = m.variables(1);
    expect(m.describe(a.addr + 8)).toMatchObject({ label: "a[2]", kind: "local", func: "main" });
    expect(m.describe(n.addr)).toMatchObject({ label: "n", kind: "param", func: "twice" });
    expect(m.describe(m.program.debug!.globals[0].at)).toMatchObject({ label: "total", kind: "global" });
    expect(m.describe(m.frames()[1].fp - 4)).toMatchObject({ label: "saved return address of twice" });
    expect(m.describe(a.addr + 12)).toMatchObject({ kind: "guard" });
  });

  it("restores the frames exactly when stepping back and forward", () => {
    const t = new Trace(compile(src).program);
    const seen = [JSON.stringify(t.machine.frames())];
    while (t.forward()) seen.push(JSON.stringify(t.machine.frames()));
    for (let i = t.length; i >= 0; i--) { t.seek(i); expect(JSON.stringify(t.machine.frames())).toBe(seen[i]); }
    t.seek(t.length);
    expect(t.machine.frames()).toEqual([]);
  });
});

describe("array bounds", () => {
  it("catches an off-by-one write to a local array", () => {
    const f = fault("int main() {\n  int a[3];\n  for (int i = 0; i <= 3; i++) a[i] = i;\n  return 0;\n}");
    expect(f?.kind).toBe("array-overflow");
    expect(f?.message).toContain('4 bytes past the end of the local array "a" of main (int[3], 12 bytes, declared at line 2)');
  });
  it("catches reads, negative indexes and indexes far outside", () => {
    expect(fault("int main() { int a[2] = {1, 2}; return a[-1]; }")?.kind).toBe("array-underflow");
    expect(fault("int main() { int a[2] = {1, 2}; int i = 1000; return a[i]; }")?.kind).toBe("array-overflow");
    expect(fault("int g[2]; int main() { g[5000] = 1; return 0; }")?.message).toContain('global array "g"');
  });
  it("checks compound assignment and increment", () => {
    expect(fault("int main() { int a[2]; a[2] += 1; return 0; }")?.kind).toBe("array-overflow");
    expect(fault("int main() { int a[2]; a[2]++; return 0; }")?.kind).toBe("array-overflow");
  });
  it("is exact inside the rounding pad of a char array", () => {
    expect(fault("int main() { char s[5]; s[5] = 1; return 0; }")?.message).toContain("1 byte past the end");
    expect(fault("int main() { char s[5]; char *p = s; return p[6]; }")?.kind).toBe("array-overflow");
  });
  it("catches an overrun through a pointer or a callee", () => {
    const callee = "void fill(int *p, int n) { for (int i = 0; i <= n; i++) p[i] = 0; }\nint main() { int a[4]; fill(a, 4); return 0; }";
    expect(fault(callee)?.message).toContain('local array "a" of main');
    expect(fault("int g[3]; int main() { int *p = g; return *(p - 1); }")?.kind).toBe("array-underflow");
    expect(fault(`int main() { char s[] = "hi"; s[2] = '!'; print_str(s); return 0; }`)?.kind).toBe("array-overflow");
  });
  it("blames the nearer of two neighbouring arrays", () => {
    expect(fault("int main() { int a[2]; int b[2]; int *p = b; p[2] = 1; return 0; }")?.message).toContain('array "b"');
  });
  it("changes nothing when it faults", () => {
    const t = runC("int main() { int a[2] = {7, 8}; a[2] = 9; return 0; }");
    const last = t.records()[t.length - 1];
    expect(last.mem).toBeNull();
    expect(last.line).toBe(1);
  });
  it("allows the one-past-the-end address, as C does", () => {
    const t = runC("int main() { int a[3] = {1, 2, 3}; int s = 0; for (int *p = a; p < a + 3; p++) s += *p; int *end = &a[3]; print_int(s); return end - a; }");
    expect(t.machine.fault).toBeNull();
    expect(t.machine.out).toBe("6");
  });
  it("cannot see a pointer that jumps past the guard space", () => {
    const skip = (ARRAY_GUARD * 2) / 4 + 2;
    expect(fault(`int g[2]; int h[2]; int main() { int *p = g; p[${skip}] = 1; return h[0]; }`)).toBeNull();
  });
  it("leaves every reference program clean", () => {
    for (const p of REF_C_PROGRAMS) expect(fault(p.source), p.id).toBeNull();
  });
});
