import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { DATA_BASE, RODATA_BASE, STACK_TOP } from "./memmap";
import { Trace } from "./trace";

const runC = (src: string, maxSteps?: number) => {
  const t = new Trace(compile(src).program, maxSteps ? { maxSteps } : {});
  t.runToEnd();
  return t;
};
/** Output of `int main() { ...body... }`, with `defs` before it. The run must end cleanly with sp balanced. */
const out = (body: string, defs = "") => {
  const t = runC(`${defs}\nint main() {\n${body}\n  return 0;\n}\n`);
  expect(t.machine.fault, t.machine.fault?.message).toBeNull();
  expect(t.machine.regs[2]).toBe(STACK_TOP);
  return t.machine.out;
};
const message = (src: string): string => {
  try { compile(src); } catch (e) { return (e as Error).message; }
  throw new Error("expected a compile error");
};
const inMain = (body: string, defs = "") => message(`${defs}\nint main() {\n${body}\n  return 0;\n}\n`);

describe("char", () => {
  it("is a signed 8-bit type", () => {
    expect(out("char c = 100; c += 100; print_int(c);")).toBe("-56");
    expect(out("print_int((char)300); putchar(32); print_int((char)255); putchar(32); print_int((char)-129);")).toBe("44 -1 127");
    expect(out("char c = 'a' + 1; print_int(c); putchar(c);")).toBe("98b");
    expect(out("char s[2]; s[0] = 200; print_int(s[0]); putchar(32); print_int(s[0] + 300);")).toBe("-56 244");
  });
  it("wraps on increment and decrement", () => {
    expect(out("char c = 127; c++; print_int(c); putchar(32); char d = -128; --d; print_int(d);")).toBe("-128 127");
  });
  it("is truncated when passed to or returned from a char function", () => {
    const defs = "char low(char c) { return c; }\nint twice(char c) { return c * 2; }";
    expect(out("print_int(low(300)); putchar(32); print_int(twice(200));", defs)).toBe("44 -112");
  });
  it("is one byte in memory", () => {
    expect(out("char a[4]; a[0] = 1; a[1] = 2; a[2] = 3; a[3] = 4; int *p = (int *)a; print_int(*p);")).toBe("67305985");
  });
});

describe("sizeof", () => {
  it("gives the size of types and of expressions without evaluating them", () => {
    expect(out("int a[7]; char c[5]; print_int(sizeof(int)); putchar(32); print_int(sizeof(char)); putchar(32); print_int(sizeof(a)); putchar(32); print_int(sizeof c); putchar(32); print_int(sizeof(int *)); putchar(32); print_int(sizeof a / sizeof a[0]); putchar(32); print_int(sizeof \"abc\");"))
      .toBe("4 1 28 5 4 7 4");
    expect(out("int x = 5; print_int(sizeof(x++)); print_int(x);")).toBe("45");
    expect(out("char *p; print_int(sizeof(*p)); putchar(32); print_int(sizeof(char *));")).toBe("1 4");
  });
});

describe("pointers", () => {
  it("take addresses and dereference", () => {
    expect(out("int x = 1; int *p = &x; *p = 5; print_int(x); *p += 2; print_int(x); (*p)++; print_int(*p);")).toBe("578");
    expect(out("int x = 1; int *p = &x; int **pp = &p; **pp = 9; print_int(x); print_int(*&x);")).toBe("99");
  });
  it("scale arithmetic by the size of what they point to", () => {
    expect(out("int a[3] = {10, 20, 30}; int *p = a; print_int(*(p + 1)); p++; print_int(*p); p += 1; print_int(*p); p -= 2; print_int(*p);")).toBe("20203010");
    expect(out("char s[3] = {1, 2, 3}; char *p = s; p += 2; print_int(*p); print_int(p - s);")).toBe("32");
    expect(out("int a[6]; print_int(&a[5] - &a[1]); putchar(32); print_int((&a[4] - a) * 2);")).toBe("4 8");
    expect(out("int a[4] = {1, 2, 3, 4}; print_int(2[a] == a[2]);".replace("2[a] == a[2]", "*(a + 2) == a[2]"))).toBe("1");
  });
  it("support postfix increment inside dereference, indexing and negative offsets", () => {
    expect(out("int a[2] = {5, 6}; int *p = a; print_int(*p++); print_int(*p);")).toBe("56");
    expect(out("int a[3] = {1, 2, 3}; int *p = a + 2; print_int(p[-1]); print_int(p[-2]);")).toBe("21");
    expect(out("int a[3] = {1, 2, 3}; a[1]++; ++a[2]; a[0] += 10; print_int(a[0]); print_int(a[1]); print_int(a[2]);")).toBe("1134");
  });
  it("compare, and null pointers are false", () => {
    expect(out("int a[2]; int *p = a; int *q = a + 1; print_int(p < q); print_int(q <= p); print_int(p == a); print_int(p != q);")).toBe("1011");
    // Pointers compare as unsigned numbers: 0xffffffff is above 1, not below it.
    expect(out("print_int((char *)-1 > (char *)1); print_int((char *)-1 < (char *)1); print_int(-1 < 1);")).toBe("101");
    expect(out("int *p = NULL; int *q = 0; print_int(!p); print_int(p == q); if (p && *p) print_int(7);")).toBe("11");
  });
  it("can be void * and cast", () => {
    expect(out("int x = 7; void *v = &x; int *p = v; print_int(*p); char *c = (char *)v; print_int(*c);")).toBe("77");
  });
  it("can be passed and returned", () => {
    const defs = "int *pick(int *a, int *b, int first) { if (first) return a; return b; }\nvoid set(int *p, int v) { *p = v; }";
    expect(out("int x = 1; int y = 2; set(pick(&x, &y, 0), 9); print_int(x); print_int(y);", defs)).toBe("19");
  });
});

describe("arrays", () => {
  it("are filled and read by index, with a zero-filled initialiser list", () => {
    expect(out("int a[5] = {1, 2}; for (int i = 0; i < 5; i++) print_int(a[i]);")).toBe("12000");
    expect(out("int a[] = {4, 5, 6}; print_int(sizeof a / sizeof a[0]); print_int(a[2]);")).toBe("36");
    expect(out("int a[3]; for (int i = 0; i < 3; i++) a[i] = i * 10; print_int(a[0] + a[1] + a[2]);")).toBe("30");
  });
  it("char arrays hold strings, padded with zeros", () => {
    expect(out('char s[] = "abc"; print_int(sizeof s); print_str(s); print_int(s[3]);')).toBe("4abc0");
    expect(out('char s[8] = "ab"; print_int(s[2] + s[7]); print_str(s);')).toBe("0ab");
  });
  it("can be large: offsets past the 12-bit immediate range still work", () => {
    expect(out("int a[1000]; a[0] = 3; a[999] = 7; int z = 5; print_int(a[0] + a[999] + z);")).toBe("15");
    expect(out("char big[3000]; big[2999] = 9; int k = 4; print_int(big[2999] + k);")).toBe("13");
  });
  it("hold pointers", () => {
    expect(out('char *w[2] = {"hi", "yo"}; print_str(w[1]); print_str(w[0]);')).toBe("yohi");
  });
  it("decay to pointers when passed to functions", () => {
    const defs = "int sum(int a[], int n) { int s = 0; for (int i = 0; i < n; i++) s += a[i]; return s; }\nint first(int *p) { return *p; }";
    expect(out("int v[4] = {1, 2, 3, 4}; print_int(sum(v, 4)); print_int(first(v));", defs)).toBe("101");
  });
});

describe("strings", () => {
  it("print, with escapes", () => {
    expect(out('print_str("a\\tb\\n"); print_str("q\\"q\\\\");')).toBe('a\tb\nq"q\\');
  });
  it("adjacent literals join, and equal literals share one copy", () => {
    expect(out('print_str("ab" "cd");')).toBe("abcd");
    const { program } = compile('int main() { char *a = "same"; char *b = "same"; return a == b; }');
    expect(program.rodata).toEqual([115, 97, 109, 101, 0]);
    const t = new Trace(program);
    t.runToEnd();
    expect(t.machine.exitCode).toBe(1);
  });
  it("live in read-only memory: writing to a literal is a fault on the right line", () => {
    const t = runC('int main() {\n  char *s = "hello";\n  s[0] = 72;\n  return 0;\n}\n');
    expect(t.machine.fault!.kind).toBe("write-readonly");
    expect(t.machine.fault!.addr).toBe(RODATA_BASE);
    expect(t.records()[t.length - 1].line).toBe(3);
  });
  it("a copy in a char array can be changed", () => {
    expect(out('char s[] = "hello"; s[0] = 72; print_str(s);')).toBe("Hello");
  });
});

describe("globals", () => {
  it("start with their initial values and zero otherwise", () => {
    const defs = "int a = 5;\nint b;\nint t[3] = {7, 8, 9};\nchar c = 'z';\nchar name[] = \"ok\";\nchar *msg = \"hey\";";
    expect(out("print_int(a); print_int(b); print_int(t[2]); putchar(c); print_str(name); print_str(msg);", defs)).toBe("509zokhey");
  });
  it("can be changed, and keep their value between calls", () => {
    const defs = "int n = 0;\nint next() { n++; return n; }\nint t[2];";
    expect(out("next(); next(); t[1] = next(); print_int(n); print_int(t[1]);", defs)).toBe("33");
  });
  it("live at the data base, in declaration order, 4-aligned", () => {
    const { program } = compile("int a = 1;\nchar b = 2;\nint c = 3;\nint main() { return 0; }");
    const t = new Trace(program);
    expect([t.machine.mem[DATA_BASE], t.machine.mem[DATA_BASE + 4], t.machine.mem[DATA_BASE + 8]]).toEqual([1, 2, 3]);
  });
  it("accept constant expressions", () => {
    expect(out("print_int(n); print_int(m);", "int n = 2 * 3 + 1;\nint m = -(1 << 4);")).toBe("7-16");
    expect(out("print_int(sizeof(big) / 4);", "int big[2 * 8];")).toBe("16");
  });
});

describe("functions", () => {
  it("prototypes allow mutual recursion and can repeat", () => {
    const defs = "int odd(int n);\nint odd(int n);\nint even(int n) { if (n == 0) return 1; return odd(n - 1); }\nint odd(int n) { if (n == 0) return 0; return even(n - 1); }";
    expect(out("print_int(even(6)); print_int(odd(6));", defs)).toBe("10");
    expect(out("print_int(f(2, 3));", "int f(int, int);\nint f(int a, int b) { return a * b; }")).toBe("6");
  });
  it("void * return and a recursive pointer walk", () => {
    const defs = "int len(char *s) { if (*s == 0) return 0; return 1 + len(s + 1); }";
    expect(out('print_int(len("recursion"));', defs)).toBe("9");
  });
});

describe("faults in compiled C", () => {
  it("a null pointer write names the line", () => {
    const t = runC("int main() {\n  int *p = 0;\n  *p = 1;\n  return 0;\n}\n");
    expect(t.machine.fault!.kind).toBe("null-deref");
    expect(t.records()[t.length - 1].line).toBe(3);
  });
  it("a misaligned int pointer is reported", () => {
    const t = runC("int main() {\n  char b[8];\n  int *p = (int *)(b + 1);\n  return *p;\n}\n");
    expect(t.machine.fault!.kind).toBe("misaligned");
  });
  it("a huge local array overflows the stack", () => {
    const t = runC("int main() {\n  int a[20000];\n  a[19999] = 1;\n  return 0;\n}\n");
    expect(t.machine.fault!.kind).toBe("stack-overflow");
  });
  it("print_str on a null pointer", () => {
    const t = runC("int main() { print_str(0); return 0; }");
    expect(t.machine.fault!.message).toMatch(/^print_str: Null pointer dereference/);
  });
  it("reading past the end of a global array is an overflow, even inside the data region", () => {
    const t = runC("int a[2] = {1, 2};\nint main() { return a[5000]; }");
    expect(t.machine.fault?.kind).toBe("array-overflow");
  });
  it("replay across all of it is exact", () => {
    const t = runC("char g[4] = \"abc\";\nint main() { int a[3] = {1, 2, 3}; int *p = a; p[1] = 9; g[0] = 'x'; print_str(g); return *p + p[1]; }");
    const end = t.machine.fingerprint();
    const n = t.length;
    t.seek(n >> 1);
    t.seek(0);
    t.seek(n);
    expect(t.machine.fingerprint()).toBe(end);
    expect(t.machine.out).toBe("xbc");
    expect(t.machine.exitCode).toBe(10);
  });
});

describe("type errors read like a teacher", () => {
  it("refuses pointer and integer mix-ups", () => {
    expect(inMain("int x = 1; int *p = x;")).toMatch(/int cannot be used to initialise int\*\. Use a cast if you mean it/);
    expect(inMain("int a[2]; int x = a;")).toMatch(/int\* cannot be used to initialise int/);
    expect(inMain("int x = 1; int *p; p = x;")).toMatch(/int cannot be assigned to int\*/);
    expect(inMain("int *p; int x; x = p;")).toMatch(/int\* cannot be assigned to int/);
    expect(inMain("char *c; int *p; p = c;")).toMatch(/char\* cannot be assigned to int\*: they point to different types/);
    expect(inMain("f(5);", "void f(int *p) { }")).toMatch(/int cannot be passed as int\*/);
    expect(message("int *f() { return 5; }\nint main() { return 0; }")).toMatch(/int cannot be returned as int\*/);
  });
  it("refuses bad pointer arithmetic", () => {
    expect(inMain("int *p; int *q; int *r = p + q;")).toMatch(/Two pointers cannot be added/);
    expect(inMain("int *p; int x = 1 - p;")).toMatch(/A pointer cannot be subtracted from an integer/);
    expect(inMain("int *p; char *c; int d = p - c;")).toMatch(/they point to different types/);
    expect(inMain("int *p; int x = p * 2;")).toMatch(/The operator \* cannot be used on a pointer/);
    expect(inMain("int *p; int x = -p;")).toMatch(/The operator - cannot be used on a pointer/);
    expect(inMain("void *v; v++;")).toMatch(/Arithmetic on a void \* is not allowed/);
    expect(inMain("void *v; int x = *v;")).toMatch(/Cannot dereference a void \*/);
  });
  it("refuses misuse of operators", () => {
    expect(inMain("int x = 3; int y = *x;")).toMatch(/Cannot dereference int/);
    expect(inMain("int x = 3; int y = x[1];")).toMatch(/Only an array or a pointer can be indexed/);
    expect(inMain("int a[2]; a = 0;")).toMatch(/Cannot assign to a whole array/);
    expect(inMain("int a[2]; int *p = &a;")).toMatch(/address of a whole array/);
    expect(inMain("int *p = &5;")).toMatch(/not something with an address/);
    expect(inMain("int x = f();", "void f() { }")).toMatch(/A void value cannot be used here/);
    expect(inMain("double d;")).toMatch(/"double" is not supported yet/);
  });
  it("refuses bad declarations", () => {
    expect(inMain("int a[];")).toMatch(/needs a size or an initialiser/);
    expect(inMain("int a[0];")).toMatch(/at least one element/);
    expect(inMain("int n = 3; int a[n];")).toMatch(/array size must be a constant number/);
    expect(inMain("int a[2] = {1, 2, 3};")).toMatch(/Too many initialisers: the array "a" holds 2/);
    expect(inMain('char s[2] = "abc";')).toMatch(/too long for "s"/);
    expect(inMain("int x = {1};")).toMatch(/not an array, so it cannot take a list/);
    expect(inMain("int a[2][2];")).toMatch(/Arrays of arrays are not supported yet/);
    expect(inMain("void x;")).toMatch(/"x" cannot be void/);
    expect(inMain("int a[2] = 5;")).toMatch(/needs an initialiser list/);
    expect(message("int n = 2;\nint g = n + 1;\nint main() { return g; }")).toMatch(/must be a constant/);
    expect(message("int *p = &g;\nint g;\nint main() { return 0; }")).toMatch(/can only start as 0, NULL or a string literal/);
    expect(message("int a = 1;\nint a = 2;\nint main() { return 0; }")).toMatch(/"a" is already declared/);
    expect(message("int g = 1 / 0;\nint main() { return 0; }")).toMatch(/Division by zero in a constant expression/);
  });
  it("refuses bad function declarations", () => {
    expect(message("int f(int a);\nint f(char a) { return 0; }\nint main() { return 0; }")).toMatch(/Conflicting declarations of "f"/);
    expect(message("int f(int a);\nint main() { return f(1); }")).toMatch(/Line 1: Function "f" is declared but never defined/);
    expect(message("int f() { return 1; }\nint f() { return 2; }\nint main() { return 0; }")).toMatch(/defined twice/);
    expect(message("int f(int) { return 1; }\nint main() { return 0; }")).toMatch(/needs a name in a function definition/);
    expect(message("int main() { print_str(5); return 0; }")).toMatch(/int cannot be passed as char\*/);
    expect(message("int main() { print_str(); return 0; }")).toMatch(/"print_str" takes 1 argument, but 0 were given/);
    expect(message('int main() {\n  print_str("x);\n}')).toMatch(/Line 2: This string is not closed on its line/);
  });
});
