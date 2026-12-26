import { describe, expect, it } from "vitest";
import { assemble } from "./asm";
import { compile } from "./cc";
import { Machine } from "./machine";
import { HEAP_BASE, HEAP_REDZONE } from "./memmap";
import { Trace } from "./trace";

const runC = (src: string) => {
  const t = new Trace(compile(src).program);
  t.runToEnd();
  return t;
};
const lastLine = (t: Trace) => t.records()[t.length - 1].line;
const faultOf = (src: string) => {
  const t = runC(src);
  expect(t.machine.fault, "the run should fault").not.toBeNull();
  return { f: t.machine.fault!, t };
};

describe("malloc and free", () => {
  it("hands out 8-aligned blocks from the bottom of the heap with guard space between them", () => {
    const t = runC("int main() {\n  int *a = malloc(20);\n  int *b = malloc(8);\n  return 0;\n}\n");
    const [a, b] = t.machine.allocations();
    expect(a).toMatchObject({ addr: HEAP_BASE + HEAP_REDZONE, size: 20, cap: 24, state: "live", allocLine: 2, freeStep: null });
    expect(b).toMatchObject({ size: 8, cap: 8, allocLine: 3 });
    expect(b.addr - (a.addr + a.cap)).toBe(HEAP_REDZONE);
    expect(a.addr % 8).toBe(0);
    expect(b.addr % 8).toBe(0);
    expect(t.machine.heapEnd()).toBe(b.addr + b.cap);
  });

  it("returns zeroed memory from a fresh heap", () => {
    const t = runC("int main() { int *a = malloc(8); print_int(a[0] + a[1]); return 0; }");
    expect(t.machine.out).toBe("0");
  });

  it("records who allocated and who freed, with steps, pcs and lines", () => {
    const t = runC("int main() {\n  int *p = malloc(4);\n  free(p);\n  return 0;\n}\n");
    const b = t.machine.allocations()[0];
    expect(b).toMatchObject({ state: "freed", allocLine: 2, freeLine: 3 });
    expect(b.allocStep).toBeLessThan(b.freeStep!);
    expect(t.records()[b.allocStep].events.some((e) => e.kind === "malloc")).toBe(true);
    expect(t.records()[b.freeStep!].pc).toBe(b.freePc);
  });

  it("does not reuse a freed block while there is fresh heap, so dangling pointers stay catchable", () => {
    const t = runC("int main() { int *p = malloc(8); free(p); int *q = malloc(8); print_int(p == q); return 0; }");
    expect(t.machine.out).toBe("0");
  });

  it("reuses the oldest freed block once the heap is full", () => {
    const t = runC("int main() {\n  int sum = 0;\n  for (int i = 0; i < 400; i++) {\n    int *p = malloc(1000);\n    p[0] = i;\n    free(p);\n  }\n  return sum;\n}\n");
    expect(t.machine.fault).toBeNull();
    const n = t.machine.allocations().length;
    expect(n).toBeGreaterThan(200);
    expect(n).toBeLessThan(300);
    const reused = t.records().flatMap((r) => r.events).filter((e) => e.kind === "malloc" && e.detail.includes("reusing a freed block"));
    expect(reused.length).toBeGreaterThan(100);
  });

  it("when reusing, picks the block that was freed first", () => {
    const t = runC("int main() {\n  char *a = malloc(100000);\n  char *b = malloc(100000);\n  free(a);\n  free(b);\n  char *c = malloc(90000);\n  print_int(c == a);\n  print_int(c == b);\n  return 0;\n}\n");
    expect(t.machine.fault, t.machine.fault?.message).toBeNull();
    expect(t.machine.out).toBe("10");
  });

  it("returns NULL when there is not enough heap, for any way of asking", () => {
    const t = runC("int main() { print_int(malloc(2000000) == 0); print_int(malloc(-1) == 0); print_int(calloc(65536, 65536) == 0); print_int(malloc(8) == 0); return 0; }");
    expect(t.machine.out).toBe("1110");
    expect(t.records().flatMap((r) => r.events).filter((e) => e.kind === "malloc-fail")).toHaveLength(3);
  });

  it("free(NULL) does nothing", () => {
    const t = runC("int main() { free(0); return 0; }");
    expect(t.machine.fault).toBeNull();
    expect(t.records().flatMap((r) => r.events).some((e) => e.detail === "free(NULL): nothing to do")).toBe(true);
  });

  it("calloc zeroes reused memory, and the zeroing is undone going back", () => {
    const t = runC("int main() {\n  int *p = malloc(200000);\n  p[0] = 7;\n  p[1] = 9;\n  free(p);\n  int *q = calloc(40000, sizeof(int));\n  print_int(q == p);\n  print_int(q[0]);\n  print_int(q[1]);\n  print_int(q[39999]);\n  return 0;\n}\n");
    expect(t.machine.fault, t.machine.fault?.message).toBeNull();
    expect(t.machine.out).toBe("1000");
    const rec = t.records().find((r) => r.bulk)!;
    // Only the bytes that differ are recorded: from the first nonzero byte to the last.
    expect(rec.bulk!.before).toEqual([7, 0, 0, 0, 9]);
    expect(rec.bulk!.after).toEqual([0, 0, 0, 0, 0]);
    const end = t.machine.fingerprint();
    t.seek(rec.n);
    expect(t.machine.mem[rec.bulk!.addr]).toBe(7);
    t.seek(t.length);
    expect(t.machine.fingerprint()).toBe(end);
  });

  it("can be called straight from assembly", () => {
    const t = new Trace(assemble("li a0, 16\nli a7, 4\necall\nli t0, 42\nsw t0, 12(a0)\nlw a1, 12(a0)\nli a7, 93\necall"));
    t.runToEnd();
    expect(t.machine.fault).toBeNull();
    expect(t.machine.regs[11]).toBe(42);
    expect(t.machine.regs[10]).toBe(HEAP_BASE + HEAP_REDZONE);
  });
});

describe("heap bugs are caught exactly", () => {
  it("use after free: names the block, where it was freed and where it was allocated", () => {
    const { f, t } = faultOf("int main() {\n  int *p = malloc(16);\n  p[0] = 5;\n  free(p);\n  return p[0];\n}\n");
    expect(f.kind).toBe("use-after-free");
    expect(f.message).toMatch(/^Use after free: load of 4 bytes at 0x00020010 is inside the 16-byte block at 0x00020010, which was freed at line 4 \(allocated at line 2\)$/);
    expect(lastLine(t)).toBe(5);
    const w = faultOf("int main() {\n  int *p = malloc(16);\n  free(p);\n  p[1] = 1;\n  return 0;\n}\n");
    expect(w.f.kind).toBe("use-after-free");
    expect(w.f.message).toMatch(/store of 4 bytes/);
  });

  it("a faulting access changes nothing", () => {
    const { f, t } = faultOf("int main() {\n  int *a = malloc(5 * sizeof(int));\n  for (int i = 0; i <= 5; i++) a[i] = 7;\n  return 0;\n}\n");
    expect(f.kind).toBe("heap-overflow");
    expect(t.machine.mem[f.addr!]).toBe(0);
    expect(t.machine.halted).toBe(true);
  });

  it("buffer overflow by one element", () => {
    const { f, t } = faultOf("int main() {\n  int *a = malloc(5 * sizeof(int));\n  for (int i = 0; i <= 5; i++) a[i] = i;\n  return 0;\n}\n");
    expect(f.kind).toBe("heap-overflow");
    expect(f.message).toBe("Heap buffer overflow: store of 4 bytes at 0x00020024 is 4 bytes past the end of the 20-byte block at 0x00020010 (allocated at line 2)");
    expect(lastLine(t)).toBe(3);
  });

  it("buffer underflow", () => {
    const { f } = faultOf("int main() {\n  int *a = malloc(20);\n  a[-1] = 1;\n  return 0;\n}\n");
    expect(f.kind).toBe("heap-underflow");
    expect(f.message).toMatch(/is 4 bytes before the start of the 20-byte block at 0x00020010/);
  });

  it("an overflow into the guard space is blamed on the block before it, an underflow on the block after", () => {
    const two = "int main() {\n  int *a = malloc(20);\n  int *b = malloc(20);\n  %s\n  return 0;\n}\n";
    const over = faultOf(two.replace("%s", "a[6] = 1;")).f;
    expect(over.kind).toBe("heap-overflow");
    expect(over.message).toMatch(/is 8 bytes past the end of the 20-byte block at 0x00020010/);
    const under = faultOf(two.replace("%s", "b[-1] = 1;")).f;
    expect(under.kind).toBe("heap-underflow");
    expect(under.message).toMatch(/is 4 bytes before the start of the 20-byte block at 0x00020038/);
  });

  it("running off the end of the last block is an overflow, also when its size is a multiple of 8", () => {
    for (const [size, at] of [[8, 2], [16, 4], [20, 6]]) {
      const { f } = faultOf(`int main() {\n  int *a = malloc(${size});\n  a[${at}] = 1;\n  return 0;\n}\n`);
      expect(f.kind, `malloc(${size})`).toBe("heap-overflow");
      expect(f.message).toContain(`past the end of the ${size}-byte block`);
    }
    expect(faultOf("int main() { int *a = malloc(8); a[6] = 1; return 0; }").f.kind).toBe("heap-wild");
  });

  it("an overflow far beyond the heap in use is a wild access", () => {
    const { f } = faultOf("int main() {\n  int *a = malloc(20);\n  a[100] = 1;\n  return 0;\n}\n");
    expect(f.kind).toBe("heap-wild");
    expect(f.message).toMatch(/never allocated/);
  });

  it("touching the heap before anything was allocated is a wild access", () => {
    const { f } = faultOf("int main() {\n  int *p = (int *)131072;\n  *p = 1;\n  return 0;\n}\n");
    expect(f.kind).toBe("heap-wild");
  });

  it("malloc(0) gives a block with nothing usable in it", () => {
    expect(faultOf("int main() { int *p = malloc(0); *p = 1; return 0; }").f.kind).toBe("heap-wild");
  });

  it("double free", () => {
    const { f, t } = faultOf("int main() {\n  int *p = malloc(4);\n  free(p);\n  free(p);\n  return 0;\n}\n");
    expect(f.kind).toBe("double-free");
    expect(f.message).toBe("Double free: the block at 0x00020010 was already freed at line 3");
    expect(lastLine(t)).toBe(4);
  });

  it("freeing what malloc never returned", () => {
    const stack = faultOf("int main() {\n  int x = 1;\n  free(&x);\n  return 0;\n}\n").f;
    expect(stack.kind).toBe("invalid-free");
    expect(stack.message).toMatch(/was not returned by malloc/);
    const inside = faultOf("int main() {\n  int *p = malloc(16);\n  free(p + 1);\n  return 0;\n}\n").f;
    expect(inside.kind).toBe("invalid-free");
    expect(inside.message).toMatch(/is inside the 16-byte block at 0x00020010; free needs the address malloc returned/);
    expect(faultOf("int main() { free((void *)8); return 0; }").f.kind).toBe("invalid-free");
  });

  it("the library functions are checked too", () => {
    const { f } = faultOf("int main() {\n  char *s = malloc(4);\n  s[0] = 104;\n  s[1] = 0;\n  free(s);\n  print_str(s);\n  return 0;\n}\n");
    expect(f.kind).toBe("use-after-free");
    expect(f.message).toMatch(/^print_str: Use after free/);
  });
});

describe("leaks", () => {
  const src = "int main() {\n  int *a = malloc(10);\n  int *b = malloc(30);\n  free(a);\n  return 3;\n}\n";
  it("are listed at exit, with the line that allocated them, and are not a failure", () => {
    const t = runC(src);
    expect(t.machine.fault).toBeNull();
    expect(t.machine.exitCode).toBe(3);
    expect(t.machine.leaks()).toHaveLength(1);
    expect(t.machine.leaks()[0]).toMatchObject({ size: 30, allocLine: 3 });
    const events = t.records()[t.length - 1].events;
    expect(events.map((e) => e.kind)).toEqual(["exit", "leak", "leak-summary"]);
    expect(events[1].detail).toMatch(/^Leaked 30 bytes at 0x[0-9a-f]{8} \(allocated at line 3\)$/);
    expect(events[2].detail).toBe("1 block (30 bytes) still allocated at exit");
    expect(events.every((e) => e.provenance === "runtime")).toBe(true);
  });
  it("are not reported when everything was freed, or when the program crashed", () => {
    const clean = runC("int main() { int *p = malloc(4); free(p); return 0; }");
    expect(clean.machine.leaks()).toEqual([]);
    expect(clean.records()[clean.length - 1].events.map((e) => e.kind)).toEqual(["exit"]);
    const crash = runC("int main() { int *p = malloc(4); free(p); free(p); return 0; }");
    expect(crash.records().flatMap((r) => r.events).some((e) => e.kind === "leak")).toBe(false);
  });
});

describe("the allocation table is part of the replayable state", () => {
  const src = "int main() {\n  int *a = malloc(8);\n  a[0] = 1;\n  int *b = calloc(2, 4);\n  b[1] = 2;\n  free(a);\n  free(b);\n  return 0;\n}\n";
  it("is identical after going back and forward at every step", () => {
    const t = new Trace(compile(src).program);
    const forward = [t.machine.fingerprint()];
    while (t.forward()) forward.push(t.machine.fingerprint());
    const n = t.length;
    for (let i = n - 1; i >= 0; i--) {
      t.back();
      expect(t.machine.fingerprint(), `back to ${i}`).toBe(forward[i]);
    }
    expect(t.machine.allocations()).toEqual([]);
    expect(t.machine.heapEnd()).toBe(HEAP_BASE);
    for (let i = 1; i <= n; i++) {
      t.forward();
      expect(t.machine.fingerprint(), `replay to ${i}`).toBe(forward[i]);
    }
    expect(t.machine.allocations().map((b) => b.state)).toEqual(["freed", "freed"]);
  });
  it("records are plain JSON, heap deltas included", () => {
    const t = new Trace(compile(src).program);
    t.runToEnd();
    expect(JSON.parse(JSON.stringify(t.records()))).toEqual(t.records());
    expect(t.records().filter((r) => r.heap)).toHaveLength(4);
  });
  it("a machine built from the same program reaches the same table", () => {
    const p = compile(src).program;
    const a = new Trace(p), b = new Machine(p);
    a.runToEnd();
    while (b.step()) { /* run */ }
    expect(b.allocations()).toEqual(a.machine.allocations());
  });
});
