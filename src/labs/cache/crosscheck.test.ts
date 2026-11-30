import { describe, expect, it } from "vitest";
import { Runner } from "../../engine/runner";
import { cacheEngine, DEFAULT_CONFIG, type CacheConfig } from "./cacheEngine";

/**
 * Cross-check. Two parts:
 * 1. Hand-computed traces (worked on paper, see comments).
 * 2. Independent reference model, written separately from the engine,
 *    compared on 200 seeded random traces. LRU and FIFO only (Random depends on the engine RNG).
 */

const run = (over: Partial<CacheConfig>) => {
  const r = new Runner(cacheEngine, { ...DEFAULT_CONFIG, ...over });
  for (let i = 0; i < 2000 && !r.getSnapshot().frame.halted; i++) r.step();
  return r.getSnapshot().frame.state;
};
const trace = (addrs: number[], kinds?: string[]) =>
  addrs.map((a, i) => `${kinds?.[i] ?? "R"} 0x${a.toString(16)}`).join("\n");

describe("cache hand-computed set", () => {
  it("direct-mapped, 64 B, 16 B blocks: blocks 0,8,0,6,8", () => {
    // 4 sets. Block b maps to set b mod 4: 0->0, 8->0, 0->0, 6->2, 8->0.
    // 0 miss(C) | 8 miss(C, evicts 0) | 0 miss(conflict) | 6 miss(C) | 8 miss(conflict)
    const s = run({ size: 64, ways: 1, source: trace([0x00, 0x80, 0x00, 0x60, 0x80]) });
    expect([s.hits, s.misses, s.compulsory, s.conflict, s.capacity]).toEqual([0, 5, 3, 2, 0]);
    expect(s.memReads).toBe(5);
  });
  it("2-way LRU, 64 B, 16 B blocks: blocks 0,2,4,0,2,4 all map to set 0", () => {
    // 2 sets, 2 ways. Cycle of 3 blocks through 2 ways under LRU: every access misses.
    // First 3 compulsory. Last 3: a 4-line fully associative cache would hit, so conflict.
    const s = run({ size: 64, ways: 2, policy: "lru", source: trace([0x00, 0x20, 0x40, 0x00, 0x20, 0x40]) });
    expect([s.hits, s.misses, s.compulsory, s.conflict, s.capacity]).toEqual([0, 6, 3, 3, 0]);
  });
  it("fully associative LRU, 2 lines: blocks 0,1,0,2,1", () => {
    // 0 m | 1 m | 0 h (0 now MRU) | 2 m (evicts 1) | 1 m (evicts 0). 1 hit, 4 misses.
    // 1 re-reference after eviction in a 2-line FA cache: capacity miss.
    const s = run({ size: 32, ways: 0, policy: "lru", source: trace([0x00, 0x10, 0x00, 0x20, 0x10]) });
    expect([s.hits, s.misses, s.compulsory, s.capacity]).toEqual([1, 4, 3, 1]);
  });
  it("fully associative FIFO, 2 lines: blocks 0,1,0,2,0", () => {
    // 0 m | 1 m | 0 h (FIFO ignores hit) | 2 m (evicts 0, oldest) | 0 m (evicts 1). 1 hit, 4 misses.
    const s = run({ size: 32, ways: 0, policy: "fifo", source: trace([0x00, 0x10, 0x00, 0x20, 0x00]) });
    expect([s.hits, s.misses]).toEqual([1, 4]);
  });
  it("write-back dirty eviction: W 0x00, R 0x80, R 0x00 in 128 B direct-mapped", () => {
    // W miss fills dirty | R 0x80 evicts dirty line: 1 memory write | R 0x00 evicts clean line.
    const s = run({ source: trace([0x00, 0x80, 0x00], ["W", "R", "R"]) });
    expect([s.misses, s.memReads, s.memWrites]).toEqual([3, 3, 1]);
  });
  it("AMAT: 3 hits in 4 accesses, hit 1, penalty 100 -> 26", () => {
    // Miss rate 0.25. AMAT = 1 + 0.25 * 100 = 26.
    const s = run({ source: trace([0x00, 0x04, 0x08, 0x0c]) });
    expect([s.hits, s.misses]).toEqual([3, 1]);
    const rows = cacheEngine.inspect(s);
    expect(rows.find((r) => r.name === "AMAT")!.value).toBe("26.00 cycles");
  });
});

// ---- independent reference model (does not share code with the engine) ----
interface RefLine { block: number; dirty: boolean }
function reference(c: { size: number; block: number; ways: number; policy: "lru" | "fifo"; write: "back" | "through"; allocate: "write-allocate" | "no-write-allocate" }, ops: { w: boolean; addr: number }[]) {
  const nLines = c.size / c.block;
  const ways = c.ways === 0 ? nLines : c.ways;
  const nSets = nLines / ways;
  // Each set is an array ordered from next-victim (front) to last-victim (back).
  const sets: RefLine[][] = Array.from({ length: nSets }, () => []);
  const everSeen = new Set<number>();
  let fa: number[] = []; // fully associative LRU shadow, front = oldest
  const r = { hits: 0, misses: 0, compulsory: 0, conflict: 0, capacity: 0, memReads: 0, memWrites: 0 };
  for (const op of ops) {
    const b = Math.floor(op.addr / c.block);
    const set = sets[b % nSets];
    const first = !everSeen.has(b);
    everSeen.add(b);
    const inFa = fa.includes(b);
    fa = fa.filter((x) => x !== b);
    fa.push(b);
    if (fa.length > nLines) fa.shift();
    const pos = set.findIndex((l) => l.block === b);
    if (pos >= 0) {
      r.hits++;
      const line = set[pos];
      if (op.w) { if (c.write === "back") line.dirty = true; else r.memWrites++; }
      if (c.policy === "lru") { set.splice(pos, 1); set.push(line); }
    } else {
      r.misses++;
      if (first) r.compulsory++; else if (inFa) r.conflict++; else r.capacity++;
      if (op.w && c.allocate === "no-write-allocate") { r.memWrites++; continue; }
      if (set.length === ways) { const v = set.shift()!; if (v.dirty) r.memWrites++; }
      set.push({ block: b, dirty: op.w && c.write === "back" });
      r.memReads++;
      if (op.w && c.write === "through") r.memWrites++;
    }
  }
  return r;
}

function rng(seed: number) {
  let x = seed >>> 0;
  return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 2 ** 32; };
}

describe("cache engine vs independent reference model", () => {
  const sizes = [32, 64, 128, 256];
  const blocks = [4, 16, 32];
  const ways = [1, 2, 4, 0];
  let n = 0;
  for (let t = 0; t < 200; t++) {
    const rand = rng(1000 + t);
    const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
    const size = pick(sizes);
    let block = pick(blocks);
    if (block > size) block = size;
    const w = pick(ways);
    const policy = pick(["lru", "fifo"] as const);
    const write = pick(["back", "through"] as const);
    const allocate = pick(["write-allocate", "no-write-allocate"] as const);
    const len = 20 + Math.floor(rand() * 60);
    const span = pick([64, 256, 1024]);
    const ops = Array.from({ length: len }, () => ({ w: rand() < 0.3, addr: Math.floor(rand() * span) }));
    n++;
    it(`random trace ${n}: ${size}B/${block}B ${w === 0 ? "FA" : w + "-way"} ${policy} ${write} ${allocate}`, () => {
      const source = ops.map((o) => `${o.w ? "W" : "R"} ${o.addr}`).join("\n");
      const s = run({ size, block, ways: w, policy, write, allocate, source });
      const ref = reference({ size, block, ways: w, policy, write, allocate }, ops);
      expect({ hits: s.hits, misses: s.misses, compulsory: s.compulsory, conflict: s.conflict, capacity: s.capacity, memReads: s.memReads, memWrites: s.memWrites }).toEqual(ref);
    });
  }
});
