import { describe, expect, it } from "vitest";
import { Runner } from "../../engine/runner";
import { cacheEngine, DEFAULT_CONFIG, parseAccesses, SAMPLE, type CacheConfig } from "./cacheEngine";

const run = (over: Partial<CacheConfig> = {}) => {
  const r = new Runner(cacheEngine, { ...DEFAULT_CONFIG, ...over });
  for (let i = 0; i < 600 && !r.getSnapshot().frame.halted; i++) r.step();
  return r.getSnapshot().frame.state;
};

describe("cache parser", () => {
  it("accepts bare addresses, W, and repeat counts", () => {
    const a = parseAccesses("0x10\nW 32\nR 0x40 x3");
    expect(a.map((x) => x.kind)).toEqual(["R", "W", "R", "R", "R"]);
    expect(a[1].addr).toBe(32);
  });
  it("rejects bad lines", () => {
    expect(() => parseAccesses("R 0x10000")).toThrow(/does not fit/);
    expect(() => parseAccesses("hello")).toThrow(/Line 1/);
  });
});

describe("cache engine", () => {
  it("splits the address into tag, index and offset", () => {
    const s = run({ source: "R 0x0080" });
    expect(s.cfg).toMatchObject({ offsetBits: 4, indexBits: 3, tagBits: 9, sets: 8, ways: 1 });
    expect(s.last).toMatchObject({ tag: 1, index: 0, offset: 0 });
  });
  it("direct-mapped: 0x0000 and 0x0080 conflict every time", () => {
    const s = run();
    expect([s.hits, s.misses, s.compulsory, s.conflict, s.capacity]).toEqual([0, 6, 2, 4, 0]);
  });
  it("2-way removes the conflict misses", () => {
    const s = run({ ways: 2 });
    expect([s.hits, s.misses, s.compulsory, s.conflict]).toEqual([4, 2, 2, 0]);
  });
  it("LRU and FIFO differ on the same trace", () => {
    const source = "R 0x00\nR 0x10\nR 0x20\nR 0x30\nR 0x00\nR 0x40\nR 0x00";
    const lru = run({ size: 64, ways: 0, policy: "lru", source });
    const fifo = run({ size: 64, ways: 0, policy: "fifo", source });
    expect(lru.hits).toBe(2);
    expect(fifo.hits).toBe(1);
  });
  it("random replacement is deterministic", () => {
    const source = "R 0x00\nR 0x10\nR 0x20\nR 0x30\nR 0x40\nR 0x00\nR 0x10\nR 0x20";
    expect(run({ size: 64, ways: 0, policy: "random", source })).toEqual(run({ size: 64, ways: 0, policy: "random", source }));
  });
  it("classifies capacity misses", () => {
    const s = run({ size: 64, ways: 0, source: "R 0x00\nR 0x10\nR 0x20\nR 0x30\nR 0x40\nR 0x00" });
    expect(s.capacity).toBe(1);
  });
  it("write-back writes a dirty line to memory only when evicted", () => {
    const wb = run({ source: "W 0x0000\nW 0x0000" });
    expect(wb.memWrites).toBe(0);
    expect(run({ source: "W 0x0000\nR 0x0080" }).memWrites).toBe(1);
  });
  it("write-through writes memory on every write", () => {
    expect(run({ write: "through", source: "W 0x0000\nW 0x0000\nW 0x0000" }).memWrites).toBe(3);
  });
  it("no-write-allocate does not fill on a write miss", () => {
    const na = run({ allocate: "no-write-allocate", source: "W 0x0\nR 0x0" });
    expect(na.hits).toBe(0);
    const wa = run({ allocate: "write-allocate", source: "W 0x0\nR 0x0" });
    expect(wa.hits).toBe(1);
  });
  it("sample trace file matches the sample constant", () => {
    expect(parseAccesses(SAMPLE)).toHaveLength(6);
  });
});
