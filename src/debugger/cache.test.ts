import { describe, expect, it } from "vitest";
import { runCache, DEFAULT_GEOMETRY } from "./cache";
import { compile } from "./cc";
import { Trace } from "./trace";

const SRC = `int a[32];
int main(void) {
  int s = 0;
  for (int i = 0; i < 32; i++)
    s += a[i];
  return s;
}`;

describe("cache view of a trace", () => {
  const t = new Trace(compile(SRC).program);
  t.runToEnd();
  const run = (g = {}) => runCache(t.records(), t.position, { ...DEFAULT_GEOMETRY, ...g });

  it("counts every load and store once and charges it to a line", () => {
    const r = run();
    const made = t.records().filter((x) => x.access).length;
    expect(r.state.hits + r.state.misses).toBe(made);
    expect(r.lines.reduce((n, l) => n + l.accesses, 0)).toBe(made);
    expect(r.lines.reduce((n, l) => n + l.misses, 0)).toBe(r.state.misses);
  });

  it("shows spatial locality: bigger blocks miss less on an array walk", () => {
    expect(run({ stack: false, block: 4 }).state.misses).toBe(32);
    expect(run({ stack: false, block: 16 }).state.misses).toBe(8);
    expect(run({ stack: false }).lines.map((l) => l.line)).toEqual([5]);
  });

  it("uses every address bit", () => {
    const c = run().state.cfg;
    expect(c.tagBits + c.indexBits + c.offsetBits).toBe(19);
  });

  it("only includes what has run", () => expect(runCache(t.records(), 0, DEFAULT_GEOMETRY).state.hits).toBe(0));
});
