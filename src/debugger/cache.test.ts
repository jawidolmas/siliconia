import { describe, expect, it } from "vitest";
import { CacheOutcomes, runCache, DEFAULT_GEOMETRY, MAX_ACCESSES } from "./cache";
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

  const upTo = (g = DEFAULT_GEOMETRY, position = t.records().length) => new CacheOutcomes(g).upTo(t.records(), position);

  it("says for each load and store whether it hit, and agrees with the cache view", () => {
    const o = upTo(), r = run();
    expect(o.size).toBe(r.state.hits + r.state.misses);
    expect([...o.values()].filter((x) => !x.hit)).toHaveLength(r.state.misses);
    for (const [i, x] of o) {
      expect(t.records()[i].access).not.toBeNull();
      expect(x.hit).toBe(x.kind === null);
    }
    const kinds = (k: string) => [...o.values()].filter((x) => x.kind === k).length;
    expect([kinds("compulsory"), kinds("conflict"), kinds("capacity")]).toEqual([r.state.compulsory, r.state.conflict, r.state.capacity]);
  });

  it("gives the same answer for an access whatever position it was asked from, and going back changes nothing", () => {
    const records = t.records(), half = Math.floor(records.length / 2);
    const c = new CacheOutcomes(DEFAULT_GEOMETRY);
    const first = new Map(c.upTo(records, half));
    expect(first.size).toBe(runCache(records, half, DEFAULT_GEOMETRY).state.hits + runCache(records, half, DEFAULT_GEOMETRY).state.misses);
    const all = new Map(c.upTo(records, records.length));
    expect(c.upTo(records, 3).size).toBe(all.size);
    expect(all).toEqual(upTo());
    for (const [i, x] of first) expect(all.get(i)).toEqual(x);
  });

  it("leaves stack accesses out when asked, as the cache view does", () => {
    const g = { ...DEFAULT_GEOMETRY, stack: false }, r = runCache(t.records(), t.position, g);
    const o = upTo(g);
    expect(o.size).toBe(r.state.hits + r.state.misses);
    for (const i of o.keys()) expect(t.records()[i].access!.addr).toBeLessThan(0x60000);
  });

  it("stops at the first MAX_ACCESSES accesses", () => {
    const long = new Trace(compile("int a[2000];\nint main(void) {\n  int s = 0;\n  for (int k = 0; k < 3; k++)\n    for (int i = 0; i < 2000; i++) s += a[i];\n  return s;\n}").program);
    long.runToEnd();
    const c = new CacheOutcomes(DEFAULT_GEOMETRY);
    expect(c.upTo(long.records(), long.records().length).size).toBe(MAX_ACCESSES);
    expect(c.upTo(long.records(), long.records().length).size).toBe(MAX_ACCESSES);
  });

  it("only does the work that is asked for", () => {
    const c = new CacheOutcomes(DEFAULT_GEOMETRY);
    expect(c.upTo(t.records(), 0).size).toBe(0);
    const some = c.upTo(t.records(), 20).size;
    expect(some).toBe(t.records().slice(0, 20).filter((r) => r.access).length);
  });
});
