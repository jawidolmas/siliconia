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
  ["typedef and structs passed and returned by value", "#include <stdio.h>\ntypedef struct { int x; int y; } Point;\ntypedef struct Rect { Point min; Point max; } Rect;\ntypedef unsigned char byte, *bytes;\ntypedef int Row[3];\ntypedef struct Node Node;\nstruct Node { int value; Node *next; };\nstruct Name { char s[6]; };\nPoint add(Point a, Point b) { Point r = {a.x + b.x, a.y + b.y}; return r; }\nRect grow(Rect r, int by) { r.min.x -= by; r.max.x += by; return r; }\nvoid spoil(Point p) { p.x = 100; }\nstruct Name upper(struct Name n) { int i; for (i = 0; n.s[i]; i++) n.s[i] -= 32; return n; }\nPoint fib(int n) { Point p = {0, 1}; if (n == 0) return p; p = fib(n - 1); Point q = {p.y, p.x + p.y}; return q; }\nint sum(Row r) { return r[0] + r[1] + r[2]; }\nint main(void) {\n  Point a = {1, 2}, b = {10, 20};\n  Point c = add(a, b);\n  printf(\"%d %d\\n\", c.x, c.y);\n  printf(\"%d %d\\n\", add(add(a, b), add(c, c)).x, add(a, b).y);\n  spoil(a);\n  printf(\"%d\\n\", a.x);\n  Rect r = {{0, 0}, {5, 5}};\n  Rect g = grow(r, 2);\n  printf(\"%d %d %d %d\\n\", r.min.x, r.max.x, g.min.x, g.max.x);\n  struct Name n = {\"abc\"};\n  struct Name u = upper(n);\n  printf(\"%s %s %s\\n\", n.s, u.s, upper(n).s);\n  printf(\"%d %d\\n\", fib(10).x, fib(10).y);\n  Row row = {4, 5, 6};\n  byte k = 300;\n  bytes pk = &k;\n  printf(\"%d %d %d %d\\n\", sum(row), (int)sizeof(Row), *pk, (int)sizeof(Point));\n  Node second = {2, 0}, first = {1, &second};\n  Point d;\n  d = c = add(c, (a.x ? a : b));\n  printf(\"%d %d \", first.next->value, d.x);\n  printf(\"%d\\n\", (d = b).y);\n  return 0;\n}\n", "11 22\n33 22\n1\n0 5 -2 7\nabc ABC ABC\n55 89\n15 12 44 8\n2 12 20\n"],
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

  it("copies a large struct argument and result, past the reach of one load offset", () => {
    const big = "typedef struct { int a[400]; char tail; } Big;\n";
    expect(run(`${big}Big touch(Big b) { b.a[399] += 1; b.tail = 'z'; return b; }
int main(void) { int pad[500]; Big x; pad[0] = 0; x.a[399] = 7; x.tail = 'a'; Big y = touch(x); printf("%d %d %c%c", x.a[399], y.a[399], x.tail, y.tail); return pad[0]; }`)).toBe("7 8 az");
  });

  it("refuses misuse of types and temporary structs", () => {
    const p = "typedef struct { int x; } P;\nP make(void) { P p = {1}; return p; }\n";
    const main = (body: string) => message(`${p}int main(void) { ${body} return 0; }`);
    expect(main("make().x = 2;")).toMatch(/temporary copy/);
    expect(main("make().x++;")).toMatch(/temporary copy/);
    expect(main("int *q = &make().x;")).toMatch(/temporary copy/);
    expect(main("int n = make();")).toMatch(/whole P cannot be used/);
    expect(main("int P = 1;")).toMatch(/name of a type/);
    expect(main("typedef int T;")).toMatch(/outside any function/);
    expect(message("typedef int T; typedef char T; int main(void) { return 0; }")).toMatch(/already the name of a different type/);
    expect(message("typedef struct Q Q; void f(Q q) {} int main(void) { return 0; }")).toMatch(/not defined/);
    expect(message(`${p}P f(int a, int b, int c, int d, int e, int g, int h, int i) { return make(); }\nint main(void) { return 0; }`)).toMatch(/at most 7/);
    expect(message(`${p}P main(void) { return make(); }`)).toMatch(/returns int/);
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
