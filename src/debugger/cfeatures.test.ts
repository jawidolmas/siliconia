import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { Trace } from "./trace";

const run = (source: string) => {
  const t = new Trace(compile(source).program);
  t.runToEnd();
  return t.machine.out;
};
const message = (source: string) => {
  try { compile(source); } catch (e) { return (e as Error).message; }
  return "";
};
const inMain = (body: string) => message(`int main(void) { ${body} return 0; }`);

/** Each program and its output come from `gcc`. */
const PROGRAMS: [string, string, string][] = [
  ["the conditional operator", "#include <stdio.h>\nint max(int a, int b) { return a > b ? a : b; }\nint main(void) {\n  int x = 5, v = 7;\n  char *s = x > 3 ? \"big\" : \"small\";\n  int *p = x ? &v : 0;\n  unsigned u = 1 ? 5u : -1;\n  printf(\"%d %d %d\\n\", max(3, 9), x < 0 ? -1 : x == 0 ? 0 : 1, 1 ? 2 : 3);\n  printf(\"%s %d %u\\n\", s, *p, u);\n  int calls = 0;\n  int r = x > 9 ? calls++ : x;\n  printf(\"%d %d\\n\", r, calls);\n  return 0;\n}\n", "9 1 2\nbig 7 5\n5 0\n"],
  ["switch with fall-through, default and continue", "#include <stdio.h>\nint f(int n) {\n  int r = 0;\n  switch (n) {\n    case 1: r += 1;\n    case 2: r += 2; break;\n    default: r = 100; break;\n    case 4: r = 4;\n  }\n  return r;\n}\nint main(void) {\n  int i, s = 0;\n  for (i = 0; i < 6; i++) printf(\"%d \", f(i));\n  printf(\"\\n\");\n  for (i = 0; i < 6; i++) {\n    switch (i % 3) {\n      case 0: continue;\n      case 1: s += 10; break;\n      default: s += 1;\n    }\n    s += 100;\n  }\n  printf(\"%d\\n\", s);\n  switch ('b') { case 'a': printf(\"a\\n\"); break; case 'b': { int k = 2; printf(\"b%d\\n\", k); } }\n  switch (9) { case 1: printf(\"no\\n\"); }\n  return 0;\n}\n", "100 3 2 100 4 100 \n422\nb2\n"],
  ["do while with break and continue", "#include <stdio.h>\nint main(void) {\n  int i = 0, n = 0;\n  do { n += i; i++; if (i == 3) continue; } while (i < 5);\n  printf(\"%d %d\\n\", i, n);\n  do { n++; } while (0);\n  do { if (n > 5) break; n = 100; } while (1);\n  printf(\"%d\\n\", n);\n  return 0;\n}\n", "5 10\n11\n"],
  ["arrays of arrays", "#include <stdio.h>\nint m[3][3];\nint trace(int a[][3], int n) {\n  int t = 0, i;\n  for (i = 0; i < n; i++) t += a[i][i];\n  return t;\n}\nint main(void) {\n  int g[2][3] = {{1, 2, 3}, {4, 5, 6}};\n  char names[2][4] = {\"ab\", \"cde\"};\n  int i, j, s = 0;\n  for (i = 0; i < 2; i++) for (j = 0; j < 3; j++) s += g[i][j] * (i + 1);\n  printf(\"%d\\n\", s);\n  g[1][2] = 60;\n  int *p = &g[1][0];\n  printf(\"%d %d %d %d\\n\", g[1][2], p[1], (int)sizeof g, (int)sizeof g[0]);\n  for (i = 0; i < 3; i++) for (j = 0; j < 3; j++) m[i][j] = i * 3 + j;\n  printf(\"%d %d\\n\", trace(m, 3), m[2][1]);\n  printf(\"%s %c\\n\", names[1], names[0][1]);\n  printf(\"%d\\n\", *(*(g + 1) + 2));\n  return 0;\n}\n", "36\n60 5 24 12\n12 7\ncde b\n60\n"],
  ["static variables", "#include <stdio.h>\nstatic int base = 3;\nstatic int next(void) { static int c = 10; c++; return c; }\nint tally(int k) { static int total; total += k; return total + base; }\nint main(void) {\n  int a = next(); int b = next(); int c = next();\n  printf(\"%d %d %d\\n\", a, b, c);\n  int t1 = tally(5); int t2 = tally(7);\n  printf(\"%d %d\\n\", t1, t2);\n  int i;\n  for (i = 0; i < 3; i++) { static int hits = 100; hits += i; if (i == 2) printf(\"%d\\n\", hits); }\n  return 0;\n}\n", "11 12 13\n8 15\n103\n"],
  ["the address of a whole array", "#include <stdio.h>\nint main(void) {\n  int a[3] = {7, 8, 9};\n  int *p = (int *)&a;\n  printf(\"%d %d %d\\n\", p[2], (int)((char *)&a - (char *)a), (int)sizeof(*&a));\n  return 0;\n}\n", "9 0 12\n"],
];

describe("C features beyond the first subset", () => {
  it.each(PROGRAMS)("%s agrees with gcc", (_name, source, expected) => {
    expect(run(source)).toBe(expected);
  });

  it("reads a two-dimensional array with a row size in a parameter", () => {
    expect(run("int f(int m[][2]) { return m[1][1]; } int main(void) { int a[2][2] = {{1, 2}, {3, 4}}; return f(a); }")).toBe("");
  });

  it("keeps a static local in the data image, where the debugger lists it", () => {
    const c = compile("int f(void) { static int n = 4; return ++n; } int main(void) { return f(); }");
    expect(c.program.debug!.globals.map((g) => g.name)).toContain("n");
  });

  it("refuses misuse with a clear message", () => {
    expect(inMain("int a[2][];")).toMatch(/Only the first size/);
    expect(inMain("switch (1) { case 1: int x; }")).toMatch(/Put braces around a case/);
    expect(inMain("switch (1) { case 1: break; case 1: break; }")).toMatch(/case 1 twice/);
    expect(inMain("switch (1) { default: break; default: break; }")).toMatch(/two default/);
    expect(inMain("int n = 2; switch (1) { case n: break; }")).toMatch(/constant/);
    expect(inMain("int *p = 0; switch (p) { case 0: break; }")).toMatch(/needs an integer/);
    expect(inMain("case 1: return 0;")).toMatch(/directly inside the braces of a switch/);
    expect(inMain("switch (1) { case 1: continue; }")).toMatch(/only be used inside a loop/);
    expect(inMain("int a = 1; int *p = 0; int x = a ? p : 5;")).toMatch(/same type/);
    expect(inMain("break;")).toMatch(/loop or a switch/);
  });
});
