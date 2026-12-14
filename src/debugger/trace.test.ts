import { describe, expect, it } from "vitest";
import { Machine } from "./machine";
import { compile } from "./cc";
import { Trace } from "./trace";

// Stores, calls, loops and output, so registers, memory, pc and output all change along the way.
const SRC = `int fact(int n) {
  if (n <= 1) return 1;
  return n * fact(n - 1);
}
int main() {
  int s = 0;
  for (int i = 1; i <= 4; i++) {
    s += fact(i);
    print_int(s);
    putchar(32);
  }
  return s % 5;
}
`;

describe("trace: stepping back and forward", () => {
  const program = compile(SRC).program;

  it("returns to a state identical to the original after going back and forward", () => {
    const t = new Trace(program);
    const forward: string[] = [t.machine.fingerprint()];
    while (t.forward()) forward.push(t.machine.fingerprint());
    const n = t.length;
    expect(n).toBeGreaterThan(100);
    expect(t.atEnd).toBe(true);
    expect(forward).toHaveLength(n + 1);
    expect(new Set(forward).size).toBeGreaterThan(n / 2); // the states really do differ

    for (let i = n - 1; i >= 0; i--) {
      expect(t.back()).not.toBeNull();
      expect(t.machine.fingerprint(), `back to step ${i}`).toBe(forward[i]);
    }
    expect(t.back()).toBeNull();
    expect(t.machine.fingerprint()).toBe(new Machine(program).fingerprint());

    for (let i = 1; i <= n; i++) {
      t.forward();
      expect(t.machine.fingerprint(), `replay to step ${i}`).toBe(forward[i]);
    }
    expect(t.forward()).toBeNull();
    expect(t.length).toBe(n); // replay did not record anything new
  });

  it("seeks to any step in either direction", () => {
    const t = new Trace(program);
    const n = t.runToEnd();
    const fp = (k: number) => { t.seek(k); return t.machine.fingerprint(); };
    const marks = [0, 1, 37, n - 1, n, 5, n, 0, 64];
    const first = marks.map(fp);
    const again = marks.map(fp);
    expect(again).toEqual(first);
    const fresh = new Trace(program);
    fresh.seek(37);
    expect(fresh.machine.fingerprint()).toBe(first[2]);
    t.seek(n + 1000);
    expect(t.position).toBe(n);
    t.seek(-5);
    expect(t.position).toBe(0);
  });

  it("reproduces output and exit state at the end of a run, and clears them going back", () => {
    const t = new Trace(program);
    t.runToEnd();
    expect(t.machine.out).toBe("1 3 9 33 ");
    expect(t.machine.exitCode).toBe(3);
    t.back();
    expect(t.machine.halted).toBe(false);
    expect(t.machine.exitCode).toBeNull();
    t.forward();
    expect(t.machine.exitCode).toBe(3);
  });

  it("goes back across a fault and replays it", () => {
    const bad = compile("int main() {\n  int x = 1;\n  x = x / (x - 1);\n  return x;\n}\n").program;
    const t = new Trace(bad);
    t.runToEnd();
    expect(t.machine.fault!.kind).toBe("divide-by-zero");
    const stopped = t.machine.fingerprint();
    t.back();
    expect(t.machine.fault).toBeNull();
    expect(t.machine.halted).toBe(false);
    t.forward();
    expect(t.machine.fingerprint()).toBe(stopped);
  });

  it("is deterministic: two runs give the same records", () => {
    const a = new Trace(program), b = new Trace(program);
    a.runToEnd();
    b.runToEnd();
    expect(JSON.stringify(a.records())).toBe(JSON.stringify(b.records()));
  });

  it("records are plain JSON", () => {
    const t = new Trace(program);
    t.runToEnd();
    expect(JSON.parse(JSON.stringify(t.records()))).toEqual(t.records());
  });
});
