import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { GCC_EXPECTED } from "./expected";
import { Machine } from "./machine";
import { REF_C_PROGRAMS } from "./programs";
import { STACK_TOP } from "./memmap";
import { Trace } from "./trace";

const runC = (src: string, maxSteps?: number) => {
  const t = new Trace(compile(src).program, maxSteps ? { maxSteps } : {});
  t.runToEnd();
  return t;
};
/** Output of `int main() { ...body... }`. */
const out = (body: string, defs = "") => {
  const t = runC(`${defs}\nint main() {\n${body}\n  return 0;\n}\n`);
  expect(t.machine.fault, t.machine.fault?.message).toBeNull();
  return t.machine.out;
};
const message = (src: string): string => {
  try { compile(src); } catch (e) { return (e as Error).message; }
  throw new Error("expected a compile error");
};

describe("reference C programs against native gcc", () => {
  it("has twenty-six programs, each with gcc's expected result", () => {
    expect(REF_C_PROGRAMS).toHaveLength(26);
    expect(Object.keys(GCC_EXPECTED).sort()).toEqual(REF_C_PROGRAMS.map((p) => p.id).sort());
  });
  for (const p of REF_C_PROGRAMS) {
    it(`${p.id}: ${p.title}`, () => {
      const t = runC(p.source);
      const m = t.machine;
      expect(m.fault, m.fault?.message).toBeNull();
      expect(m.out).toBe(GCC_EXPECTED[p.id].output);
      expect(m.exitCode).toBe(GCC_EXPECTED[p.id].exit);
      expect(m.regs[2], "stack pointer is balanced at exit").toBe(STACK_TOP);
      expect(m.leaks(), "every block is freed").toEqual([]);
    });
  }
});

describe("source map", () => {
  const { program } = compile(REF_C_PROGRAMS[0].source);
  const lines = REF_C_PROGRAMS[0].source.split("\n");
  const lineOf = (s: string) => lines.findIndex((l) => l.includes(s)) + 1;

  it("gives every instruction of the program a source line, and none to the three startup instructions", () => {
    expect(program.srcLines.slice(0, 3)).toEqual([null, null, null]);
    expect(program.srcLines.slice(3).every((l) => l !== null && l >= 1 && l <= lines.length)).toBe(true);
  });

  it("maps an executed instruction back to the C line that produced it", () => {
    const t = new Trace(program);
    t.runToEnd();
    const mul = t.records().find((r) => r.text.startsWith("mul "))!;
    expect(mul.line).toBe(lineOf("return n * fact(n - 1)"));
    const recursiveCall = t.records().some((r) => r.events.some((e) => e.kind === "call") && r.line === lineOf("return n * fact(n - 1)"));
    expect(recursiveCall).toBe(true);
    const printed = t.records().find((r) => r.events.some((e) => e.kind === "output"))!;
    expect(printed.line).toBe(lineOf("print_int(fact(10))"));
  });

  it("lists each function with its lines and address", () => {
    const r = compile(REF_C_PROGRAMS[0].source);
    expect(r.functions.map((f) => [f.name, f.line, f.endLine])).toEqual([["fact", 1, 4], ["main", 6, 10]]);
    expect(r.functions[0].address).toBe(r.program.labels.fact);
  });

  it("uses the gcc -O0 style: arguments in a0 to a7, a frame with ra and s0", () => {
    const asm = compile("int add(int a, int b) { return a + b; }\nint main() { return add(1, 2); }\n").asm.map((l) => l.text);
    expect(asm).toContain("addi s0, sp, 16");
    expect(asm).toContain("sw ra, 12(sp)");
    expect(asm).toContain("sw a1, -16(s0)");
    expect(asm).toContain("jal ra, add");
  });
});

describe("language", () => {
  it("arithmetic, bitwise and shift operators follow C", () => {
    const cases: [string, number][] = [
      ["7 / 2", 3], ["-7 / 2", -3], ["-7 % 2", -1], ["7 % -2", 1], ["2 + 3 * 4", 14], ["(2 + 3) * 4", 20], ["10 - 3 - 2", 5],
      ["1 << 4", 16], ["-16 >> 2", -4], ["5 & 3", 1], ["5 | 3", 7], ["5 ^ 3", 6], ["~5", -6], ["-(-3)", 3], ["-2147483647 - 1", -2147483648],
      ["0xff", 255], ["'A'", 65], ["'\\n'", 10], ["1 + 2 << 3", 24], ["8 >> 1 + 1", 2], ["6 & 3 | 8", 10],
    ];
    for (const [e, v] of cases) expect(out(`print_int(${e});`), e).toBe(String(v));
  });

  it("comparisons and logic give 0 or 1", () => {
    const cases: [string, number][] = [
      ["3 < 4", 1], ["4 < 3", 0], ["3 > 4", 0], ["3 <= 3", 1], ["3 >= 4", 0], ["3 == 3", 1], ["3 != 3", 0], ["-1 < 1", 1],
      ["!0", 1], ["!5", 0], ["2 && 3", 1], ["0 && 3", 0], ["0 || 0", 0], ["0 || 7", 1], ["1 < 2 && 2 < 3", 1], ["5 && 0 || 9", 1],
    ];
    for (const [e, v] of cases) expect(out(`print_int(${e});`), e).toBe(String(v));
  });

  it("short-circuits && and ||", () => {
    const defs = "int boom(int x) { print_int(x); return 1; }";
    expect(out("int a = 0; int b = a && boom(1); int c = a || boom(2); print_int(b); print_int(c);", defs)).toBe("201");
    expect(out("int b = 1 || boom(3); int c = 1 && boom(4); print_int(b); print_int(c);", defs)).toBe("411");
  });

  it("assignment operators, increments and decrements", () => {
    expect(out("int x = 10; x += 5; x -= 3; x *= 2; x /= 4; x %= 4; print_int(x);")).toBe("2");
    expect(out("int x = 12; x &= 10; print_int(x); x |= 5; print_int(x); x ^= 3; print_int(x);")).toBe("8" + "13" + "14");
    expect(out("int i = 5; print_int(i++); print_int(i); print_int(++i); print_int(i--); print_int(--i);")).toBe("56775");
    expect(out("int a; int b; a = b = 4; print_int(a + b);")).toBe("8");
  });

  it("scoping: shadowing, block scope and for-loop scope", () => {
    expect(out("int x = 1; { int x = 2; print_int(x); } print_int(x);")).toBe("21");
    expect(out("int i = 100; for (int i = 0; i < 2; i++) print_int(i); print_int(i);")).toBe("01100");
    expect(out("int n = 0; for (int i = 0; i < 3; i++) { int k = i * 2; n += k; } print_int(n);")).toBe("6");
  });

  it("loops with break and continue, nested", () => {
    expect(out("int n = 0; for (int i = 0; i < 5; i++) { for (int j = 0; j < 5; j++) { if (j == 3) break; if (i == j) continue; n++; } } print_int(n);")).toBe("12"); // 12 is what native gcc prints for this loop
    expect(out("int i = 0; while (1) { i++; if (i > 6) break; if (i % 2) continue; print_int(i); }")).toBe("246");
    expect(out("int i = 0; for (;;) { if (i == 3) break; i++; } print_int(i);")).toBe("3");
  });

  it("functions: eight arguments, nested calls, recursion, void, and the exit code of main", () => {
    const defs = `int sum8(int a, int b, int c, int d, int e, int f, int g, int h) { return a + 2*b + 3*c + 4*d + 5*e + 6*f + 7*g + 8*h; }
int twice(int x) { return x * 2; }
void show(int x) { print_int(x); putchar(32); return; }
int fib(int n) { if (n < 2) return n; return fib(n - 1) + fib(n - 2); }`;
    expect(out("print_int(sum8(1, 2, 3, 4, 5, 6, 7, 8));", defs)).toBe("204");
    expect(out("print_int(twice(twice(3)) + twice(1));", defs)).toBe("14");
    expect(out("show(7); show(twice(4));", defs)).toBe("7 8 ");
    expect(out("print_int(fib(15));", defs)).toBe("610");
    expect(runC("int main() { return 42; }").machine.exitCode).toBe(42);
    expect(runC("int main() { }").machine.exitCode).toBe(0);
    expect(runC("int main() { exit(9); return 1; }").machine.exitCode).toBe(9);
  });

  it("a function may call one defined later in the file", () => {
    expect(out("print_int(later(4));", "int later(int x) { return x + 1; }")).toBe("5");
    expect(runC("int main() { return g(); }\nint g() { return 6; }").machine.exitCode).toBe(6);
  });

  it("an uninitialised local holds whatever the stack held before, as in real C", () => {
    const t = runC("int fill() { int a = 123; return a; }\nint peek() { int b; return b; }\nint main() { fill(); return peek(); }");
    expect(t.machine.exitCode).toBe(123);
  });
});

describe("faults in compiled programs", () => {
  it("runaway recursion is reported as a stack overflow", () => {
    const t = runC("int down(int n) { return down(n + 1) + 1; }\nint main() { return down(0); }");
    expect(t.machine.fault!.kind).toBe("stack-overflow");
    expect(t.machine.fault!.message).toMatch(/Stack overflow/);
    expect(t.records()[t.length - 1].line).toBe(1);
  });
  it("an infinite loop stops at the trace cap", () => {
    const t = runC("int main() { while (1) { } return 0; }", 1000);
    expect(t.machine.fault!.kind).toBe("step-limit");
    expect(t.machine.steps).toBe(1000);
  });
  it("division by zero points at its line", () => {
    const t = runC("int main() {\n  int d = 0;\n  return 10 / d;\n}\n");
    expect(t.machine.fault!.kind).toBe("divide-by-zero");
    expect(t.records()[t.length - 1].line).toBe(3);
  });
  it("a program too large for the code region is refused", () => {
    const body = Array.from({ length: 2500 }, (_, i) => `print_int(${i});`).join("\n");
    const { program } = compile(`int main() {\n${body}\nreturn 0;\n}`);
    expect(() => new Machine(program)).toThrow(/too large/);
  });
});

describe("compile errors name the line and say what to do", () => {
  it("syntax", () => {
    expect(message("int main() {\n  int x = 1\n  return x;\n}")).toMatch(/^Line 3: Expected ";" after the declaration, found "return"/);
    expect(message("int main() {\n  return 1;\n")).toMatch(/^Line 1: This block is never closed/);
    expect(message("int main( { }")).toMatch(/Line 1: Expected a type for a parameter/);
    expect(message("int main() { return (1 + 2; }")).toMatch(/Expected "\)" to close the parenthesis/);
    expect(message("int main() { return @; }")).toMatch(/Unexpected character "@"/);
    expect(message("int main() { 1 = 2; }")).toMatch(/left side of an assignment must be a variable/);
    expect(message("/* never closed\nint main() {}")).toMatch(/^Line 1: This comment is never closed/);
    expect(message("int main() { return 99999999999; }")).toMatch(/does not fit in an int/);
    expect(message("int main() { return 12ab; }")).toMatch(/not a valid number/);
  });
  it("names and types", () => {
    expect(message("int main() {\n  return y;\n}")).toMatch(/^Line 2: "y" is not declared/);
    expect(message("int main() { int a; int a; }")).toMatch(/"a" is already declared in this scope/);
    expect(message("int main() { return f(1); }")).toMatch(/Function "f" is not defined/);
    expect(message("int f(int a) { return a; }\nint main() { return f(1, 2); }")).toMatch(/"f" takes 1 argument, but 2 were given/);
    expect(message("void f() { return 1; }\nint main() { return 0; }")).toMatch(/"f" is void, so it cannot return a value/);
    expect(message("int f() { return; }\nint main() { return 0; }")).toMatch(/"f" returns int, so "return" needs a value/);
    expect(message("int main() { break; }")).toMatch(/"break" can only be used inside a loop/);
    expect(message("int f() { return 1; }")).toMatch(/no "main" function/);
    expect(message("int f() { return 1; }\nint f() { return 2; }\nint main() { return 0; }")).toMatch(/Function "f" is defined twice/);
    expect(message("int putchar(int c) { return c; }\nint main() { return 0; }")).toMatch(/built-in function/);
    expect(message("int f(int a,int b,int c,int d,int e,int f2,int g,int h,int i) { return 0; }")).toMatch(/9 parameters. At most 8/);
  });
  it("features that come later say so", () => {
    expect(message("int main() { unsigned x = 1; }")).toMatch(/"unsigned" is not supported yet/);
    expect(message("struct p { int x; };")).toMatch(/"struct" is not supported yet/);
    expect(message("int main() { long x; }")).toMatch(/"long" is not supported yet/);
  });
});
