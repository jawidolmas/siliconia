import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { GPP_EXPECTED } from "./expected";
import { REF_CPP_PROGRAMS } from "./programs";
import { Trace } from "./trace";
import { declare } from "./vars";
import { format } from "./view";

const run = (source: string) => {
  const t = new Trace(compile(source, "cpp").program);
  t.runToEnd();
  return t;
};
const main = (body: string) => `int main() {\n${body}\nreturn 0;\n}`;
const fault = (body: string) => run(main(body)).machine.fault?.kind;

describe("C++ programs give what g++ gives", () => {
  it("has a result for every program", () => {
    expect(Object.keys(GPP_EXPECTED).sort()).toEqual(REF_CPP_PROGRAMS.map((p) => p.id).sort());
  });
  for (const p of REF_CPP_PROGRAMS) {
    it(p.id, () => {
      const m = run(p.source).machine;
      expect(m.fault).toBeNull();
      expect([m.out, m.exitCode]).toEqual([GPP_EXPECTED[p.id].output, GPP_EXPECTED[p.id].exit]);
      expect(m.leaks()).toEqual([]);
    });
  }
  it("steps back to an identical state", () => {
    const t = new Trace(compile(REF_CPP_PROGRAMS[5].source, "cpp").program);
    const seen = [t.machine.fingerprint()];
    while (t.forward()) seen.push(t.machine.fingerprint());
    for (let i = seen.length - 2; i >= 0; i--) {
      t.back();
      expect(t.machine.fingerprint()).toBe(seen[i]);
    }
  });
});

describe("new and delete", () => {
  it("records how a block was made", () => {
    const m = run(main("int *a = new int; int *b = new int[2]; int *c = (int *)malloc(4);")).machine;
    expect(m.allocations().map((b) => b.by)).toEqual(["new", "new[]", undefined]);
  });
  it("faults on a mismatched release", () => {
    for (const body of ["int *a = new int[2]; delete a;", "int *a = new int; delete[] a;", "int *a = new int; free(a);", "int *a = (int *)malloc(4); delete a;", "int *a = new int; a = (int *)realloc(a, 8);"]) {
      expect(fault(body), body).toBe("mismatched-free");
    }
  });
  it("faults on double delete, use after delete and a full heap", () => {
    expect(fault("int *a = new int; delete a; delete a;")).toBe("double-free");
    expect(fault("int *a = new int(1); delete a; print_int(*a);")).toBe("use-after-free");
    expect(fault("int *a = new int[1000000];")).toBe("out-of-memory");
    expect(fault("int *a = nullptr; delete a; delete[] a;")).toBeUndefined();
  });
});

describe("blocks of no size", () => {
  it("can still be released", () => {
    expect(fault("int *a = new int[0]; delete[] a;")).toBeUndefined();
    expect(fault("int *a = (int *)malloc(0); free(a);")).toBeUndefined();
  });
});

describe("references and bool", () => {
  it("shows them in the program's own terms", () => {
    const t = new Trace(compile("int main() {\n  int x = 1;\n  int &r = x;\n  bool b = r == 1;\n  return 0;\n}", "cpp").program);
    let shown: string[] = [];
    while (t.forward()) {
      const vars = t.machine.frames().length ? t.machine.variables(0) : [];
      if (vars.length === 3) shown = vars.map((v) => `${declare(v.info)} = ${format(t.machine, v.addr, v.info.type)}`);
    }
    expect(shown).toEqual(["int x = 1", "int &r = → x", "bool b = true"]);
  });
  it("refuses what is wrong, with a readable message", () => {
    const bad = (body: string) => () => compile(main(body), "cpp");
    expect(bad("int &r;")).toThrow(/must be bound/);
    expect(bad("int &r = 5;")).toThrow(/temporary/);
    expect(bad("char c = 'a'; int &r = c;")).toThrow(/cannot refer to/);
    expect(bad("int *p = malloc(4);")).toThrow(/void\*/);
    expect(bad("int x = nullptr;")).toThrow(/cannot be/);
    expect(bad("bool b = true; b++;")).toThrow(/bool/);
    expect(bad("std::cout << 1;")).toThrow(/standard library/);
    expect(() => compile("class A {};", "cpp")).toThrow(/not supported in C\+\+ mode yet/);
    expect(() => compile("int &f(int &x) { return x; }\nint main() { return 0; }", "cpp")).toThrow(/reference is not supported/);
  });
  it("leaves C as it was", () => {
    expect(() => compile(main("int new = 1; int bool = new; int class = bool;"))).not.toThrow();
    expect(() => compile(main("int x = 1; int &r = x;"))).toThrow(/C\+\+/);
  });
});
