import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { DebugSession } from "./session";
import { format } from "./view";

const SRC = `int sq(int x) {
  int y = x * x;
  return y;
}
int main(void) {
  int a = sq(3);
  int *p = &a;
  return *p;
}`;

describe("line stepping", () => {
  const s = new DebugSession(compile(SRC).program);
  const m = s.trace.machine;

  it("starts at the first statement of main and skips prologues", () => {
    expect(s.line).toBe(6);
    expect(s.canBack).toBe(false);
    s.nextLine();
    expect([s.line, m.frames().map((f) => f.func)]).toEqual([2, ["main", "sq"]]);
    const x = m.variables(1)[0];
    expect(format(m, x.addr, x.info.type)).toBe("3");
  });

  it("goes back to exactly the same stops and states", () => {
    s.reset();
    const seen: string[] = [];
    while (s.canStep) { seen.push(m.fingerprint()); s.nextLine(); }
    expect(m.exitCode).toBe(9);
    for (const want of seen.reverse()) { s.prevLine(); expect(m.fingerprint()).toBe(want); }
    expect(s.canBack).toBe(false);
  });

  it("names what a pointer points at", () => {
    s.reset();
    while (s.line !== 8) s.nextLine();
    const p = m.variables(0).find((v) => v.info.name === "p")!;
    expect(format(m, p.addr, p.info.type)).toBe("→ a");
  });
});
