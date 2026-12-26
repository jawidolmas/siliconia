import { describe, expect, it } from "vitest";
import { CATALOG } from "../challenges/catalog";
import { Runner } from "../engine/runner";
import { findBug, memoryAt, simulatePipeline, type MemoryAsk } from "../challenges/checkers";
import { compile } from "../debugger/cc";
import { Trace } from "../debugger/trace";
import { cpuEngine, type CpuConfig } from "../labs/cpu/engine";
import { cacheEngine, DEFAULT_CONFIG, type CacheConfig } from "../labs/cache/cacheEngine";
import {
  challengesPassed, isRevealed, lessonStatus, LESSONS, MAX_TEXT_WORDS, newLessonProgress, nextLessons, openLesson, revealPrediction, validateLesson, validateLessons,
  type Lesson,
} from "./index";

// ---- rule 8: the catalog validates -------------------------------------------------------------------------
describe("lesson catalog", () => {
  it("has no validation errors", () => {
    expect(validateLessons(LESSONS, CATALOG)).toEqual([]);
  });
  it("has the ten curriculum lessons in order, then the pipeline and debugger lessons", () => {
    expect(LESSONS.map((l) => l.id)).toEqual([
      "binary-twos-complement", "alu-and-registers", "loads-and-stores", "control-flow", "single-cycle-datapath",
      "debugging-the-datapath", "memory-hierarchy-locality", "cache-mapping", "associativity-replacement-misses", "cache-performance",
      "pipelining-and-data-hazards", "control-hazards-and-branch-prediction",
      "pointers-and-addresses", "stack-and-heap", "arrays-and-bounds", "linked-lists",
    ]);
  });
  it("every challenge in the catalog closes exactly one lesson", () => {
    const all = LESSONS.flatMap((l) => l.challenges);
    expect(all.length).toBe(CATALOG.length);
    expect(new Set(all)).toEqual(new Set(CATALOG.map((c) => c.id)));
  });
  it("every lesson closes with the challenges the curriculum assigns", () => {
    const ids = Object.fromEntries(LESSONS.map((l) => [l.id, l.challenges]));
    expect(ids["binary-twos-complement"]).toEqual(["predict-twos-complement", "predict-signed-vs-unsigned"]);
    expect(ids["alu-and-registers"]).toEqual(["predict-sum-loop", "predict-shifts", "predict-x0"]);
    expect(ids["memory-hierarchy-locality"]).toEqual(["cache-predict-hits", "cache-stride-array"]);
    expect(ids["cache-mapping"]).toEqual(["cache-address-split", "cache-fit-two-blocks"]);
    expect(ids["loads-and-stores"]).toEqual(["predict-memory-roundtrip", "predict-array-fill"]);
    expect(ids["control-flow"]).toEqual(["predict-branch-count", "predict-jal-link"]);
    expect(ids["single-cycle-datapath"]).toEqual(["predict-faulty-cpu", "find-bug-which-signal", "find-bug-regwrite"]);
    expect(ids["debugging-the-datapath"]).toEqual(["find-bug-memwrite", "find-bug-memtoreg", "find-bug-branch-inverted", "find-bug-alu-op"]);
    expect(ids["associativity-replacement-misses"]).toEqual(["cache-kill-conflicts", "cache-policy-lru-vs-fifo", "cache-classify-misses"]);
    expect(ids["cache-performance"]).toEqual(["cache-minimize-amat", "cache-write-policy"]);
    expect(ids["pipelining-and-data-hazards"]).toEqual(["predict-pipeline-dependency-chain", "predict-pipeline-load-use", "find-bug-pipeline-forwarding"]);
    expect(ids["control-hazards-and-branch-prediction"]).toEqual(["predict-pipeline-branch-flush", "pipeline-pick-branch-policy"]);
    expect(ids["pointers-and-addresses"]).toEqual(["predict-pointer-write", "predict-swap"]);
    expect(ids["stack-and-heap"]).toEqual(["predict-heap-count", "bug-use-after-free", "bug-lost-block", "bug-double-free"]);
    expect(ids["arrays-and-bounds"]).toEqual(["bug-off-by-one", "bug-stack-array"]);
    expect(ids["linked-lists"]).toEqual(["predict-list-sum", "bug-list-null"]);
  });
  it("no text block is longer than the limit", () => {
    for (const l of LESSONS) for (const b of l.blocks) if (b.kind === "text") expect(b.body.trim().split(/\s+/).length, l.id).toBeLessThanOrEqual(MAX_TEXT_WORDS);
  });
  it("every lab block uses the same lab as at least one closing challenge", () => {
    for (const l of LESSONS) {
      const labs = new Set(l.challenges.map((id) => CATALOG.find((c) => c.id === id)!.lab));
      for (const b of l.blocks) if (b.kind === "lab") expect(labs.has(b.lab), l.id).toBe(true);
    }
  });
});

// ---- rule 7: no invented numbers. Every fact a lesson states is run through the real engines ----------------
const cpuRun = (source: string, fault: CpuConfig["fault"] = "none") => {
  const r = new Runner(cpuEngine, { source, fault });
  for (let i = 0; i < 600 && !r.getSnapshot().frame.halted; i++) r.step();
  return r.getSnapshot().frame.state;
};
const cpu = (source: string, fault: CpuConfig["fault"] = "none") => cpuRun(source, fault).regs;
/** The control signals of the one instruction in `source`, as the control unit sets them. */
const ctrlOf = (source: string) => {
  const r = new Runner(cpuEngine, { source, fault: "none" });
  r.step();
  return r.getSnapshot().frame.state.last!.ctrl;
};
const cache = (source: string, over: Partial<CacheConfig>) => {
  const r = new Runner(cacheEngine, { ...DEFAULT_CONFIG, ...over, source });
  for (let i = 0; i < 600 && !r.getSnapshot().frame.halted; i++) r.step();
  return r.getSnapshot().frame.state;
};
const reads = (...a: number[]) => a.map((n) => `R 0x${n.toString(16).toUpperCase().padStart(4, "0")}`).join("\n");
const words = (n: number, step = 4) => Array.from({ length: n }, (_, i) => i * step);

describe("lesson 1: binary and two's complement", () => {
  it("8-bit worked example", () => {
    expect((~5 & 0xff).toString(2).padStart(8, "0")).toBe("11111010");
    expect(((~5 + 1) & 0xff).toString(2).padStart(8, "0")).toBe("11111011");
    expect((0b11111011 + 0b00000101) >> 8).toBe(1);
    expect((0b11111011 + 0b00000101) & 0xff).toBe(0);
  });
  it("32-bit ranges", () => {
    expect(2 ** 32 - 1).toBe(4294967295);
    expect(-(2 ** 31)).toBe(-2147483648);
    expect(2 ** 31 - 1).toBe(2147483647);
  });
  it("the lab program gives the answers the predictions state", () => {
    const x = cpu("li x1, -1\nli x2, 1\nslt x3, x1, x2\nsltu x4, x1, x2\naddi x5, x1, 1\nlui x6, 0x80000\naddi x7, x6, -1\naddi x8, x7, 1");
    expect((x[1] >>> 0).toString(16)).toBe("ffffffff");
    expect([x[3], x[4], x[5]]).toEqual([1, 0, 0]);
    expect([x[6], x[7], x[8]]).toEqual([-2147483648, 2147483647, -2147483648]);
    expect((x[7] >>> 0).toString(16)).toBe("7fffffff");
    expect((x[8] >>> 0).toString(16)).toBe("80000000");
  });
});

describe("lesson 2: the ALU and registers", () => {
  it("x0 stays zero", () => {
    const x = cpu("li x1, 9\naddi x0, x1, 4\nadd x2, x0, x1");
    expect([x[0], x[2]]).toEqual([0, 9]);
  });
  it("li is addi with x0", () => {
    expect(cpu("li x1, 5")[1]).toBe(cpu("addi x1, x0, 5")[1]);
  });
  it("shifts", () => {
    const x = cpu("li x1, 6\nslli x2, x1, 2\nsrai x3, x2, 1");
    expect([x[2], x[3]]).toEqual([24, 12]);
  });
  it("the loop", () => {
    const x = cpu("li x1, 0\nli x2, 3\nloop: add x1, x1, x2\naddi x2, x2, -1\nbne x2, x0, loop");
    expect([x[1], x[2]]).toEqual([6, 0]);
  });
  it("sra keeps the sign and srl does not", () => {
    const x = cpu("li x1, -16\nsrai x2, x1, 2\nsrli x3, x1, 28");
    expect(x[2]).toBeLessThan(0);
    expect(x[3]).toBeGreaterThan(0);
  });
});

describe("lesson 7: memory hierarchy and locality", () => {
  const arr = reads(...words(16));
  const misses = (block: number) => cache(arr, { size: 128, ways: 1, block, policy: "lru" }).misses;
  it("16 word reads cost 4 misses with 16-byte blocks, 8 with 8-byte blocks and 2 with 32-byte blocks", () => {
    expect([misses(16), misses(8), misses(32)]).toEqual([4, 8, 2]);
  });
  it("a 128-byte cache with 128-byte blocks has one line", () => {
    expect(cache(arr, { size: 128, ways: 1, block: 128 }).cfg).toMatchObject({ sets: 1, ways: 1 });
  });
});

describe("lesson 8: cache mapping", () => {
  const cfg: Partial<CacheConfig> = { size: 64, block: 16, ways: 1, policy: "lru" };
  it("field widths of the 64-byte, 16-byte-block, direct-mapped cache", () => {
    expect(cache("R 0x0000", cfg).cfg).toMatchObject({ offsetBits: 4, indexBits: 2, tagBits: 10, sets: 4 });
  });
  it("worked example 0x00D5", () => {
    expect(cache("R 0x00D5", cfg).last).toMatchObject({ tag: 3, index: 1, offset: 5 });
    expect(0x00d5.toString(2).padStart(16, "0")).toBe("0000000011010101");
  });
  it("predict 0x2B6C", () => {
    expect(cache("R 0x2B6C", cfg).last).toMatchObject({ tag: 0xad, index: 2, offset: 12 });
    expect(0x2b6c.toString(2).padStart(16, "0")).toBe("0010101101101100");
  });
  it("0x00 and 0x40 share index 0: no hits direct-mapped, two hits 2-way", () => {
    const t = reads(0x00, 0x40, 0x00, 0x40);
    expect(cache(t, cfg)).toMatchObject({ hits: 0, misses: 4 });
    expect(cache(t, { ...cfg, ways: 2 })).toMatchObject({ hits: 2, misses: 2 });
    expect(cache("R 0x0040", cfg).last).toMatchObject({ index: 0 });
  });
});

describe("lesson 3: loads and stores", () => {
  it("the first program: loads in the opposite order, words 2 and 3 hold 11 and 30", () => {
    const s = cpuRun("li x1, 11\nli x2, 30\nsw x1, 8(x0)\nsw x2, 12(x0)\nlw x3, 12(x0)\nlw x4, 8(x0)");
    expect([s.regs[3], s.regs[4]]).toEqual([30, 11]);
    expect([s.mem[2], s.mem[3]]).toEqual([11, 30]);
  });
  it("the pointer loop runs 3 times and each word holds its own address", () => {
    const s = cpuRun("li x1, 0\nli x2, 12\nloop: sw x1, 0(x1)\naddi x1, x1, 4\nbne x1, x2, loop");
    expect(s.regs[1]).toBe(12);
    expect(s.mem.slice(0, 4)).toEqual([0, 4, 8, 0]);
  });
  it("any register can be the base: lw x5, 0(x1) with x1 = 8 reads word 2", () => {
    expect(cpu("li x1, 8\nli x2, 77\nsw x2, 8(x0)\nlw x5, 0(x1)")[5]).toBe(77);
  });
  it("a store changes no register and a load changes no memory", () => {
    const s = cpuRun("li x1, 5\nsw x1, 0(x0)");
    expect(s.regs.filter((v) => v !== 0)).toEqual([5]);
    const l = cpuRun("li x1, 5\nlw x2, 0(x0)");
    expect(l.mem.every((v) => v === 0)).toBe(true);
  });
});

describe("lesson 4: control flow", () => {
  it("the doubling loop runs 5 times and ends with x1 = 32", () => {
    const x = cpu("li x1, 1\nli x2, 20\nli x3, 0\nloop: add x1, x1, x1\naddi x3, x3, 1\nblt x1, x2, loop");
    expect([x[1], x[3]]).toEqual([32, 5]);
  });
  it("the doubling values are 2, 4, 8, 16, 32", () => {
    expect([1, 2, 4, 8, 16].map((v) => v * 2)).toEqual([2, 4, 8, 16, 32]);
  });
  it("the if and else program ends with x3 = 2 and x4 = 12", () => {
    const x = cpu("li x1, 7\nli x2, 7\nbeq x1, x2, same\nli x3, 1\nj end\nsame: li x3, 2\nend: addi x4, x3, 10");
    expect([x[3], x[4]]).toEqual([2, 12]);
  });
  it("with unequal registers the j skips the second li", () => {
    const x = cpu("li x1, 7\nli x2, 8\nbeq x1, x2, same\nli x3, 1\nj end\nsame: li x3, 2\nend: addi x4, x3, 10");
    expect([x[3], x[4]]).toEqual([1, 11]);
  });
  it("jal at address 4 saves 8 and skips the next li", () => {
    const x = cpu("li x1, 1\njal x5, far\nli x2, 5\nfar: li x3, 6");
    expect([x[1], x[5], x[2], x[3]]).toEqual([1, 8, 0, 6]);
  });
  it("j is jal with x0, so no link is kept", () => {
    expect(cpu("j end\nli x2, 5\nend: li x3, 6").slice(0, 4)).toEqual([0, 0, 0, 6]);
  });
});

describe("lesson 5: the single-cycle datapath", () => {
  it("the control table", () => {
    const row = (c: ReturnType<typeof ctrlOf>) => [c.regWrite, c.aluSrc, c.memRead, c.memWrite, c.memToReg, c.branch, c.jump].map(Number).join("") + " " + c.aluOp;
    expect(row(ctrlOf("add x3, x1, x2"))).toBe("1000000 add");
    expect(row(ctrlOf("lw x2, 4(x1)"))).toBe("1110100 add");
    expect(row(ctrlOf("sw x2, 4(x1)"))).toBe("0101000 add");
    expect(row(ctrlOf("beq x1, x2, 8\nnop\nnop"))).toBe("0000010 sub");
    expect(row(ctrlOf("jal x1, 8\nnop\nnop"))).toBe("1000001 none");
  });
  it("the lw address is the base plus the offset, computed by the ALU", () => {
    const r = new Runner(cpuEngine, { source: "li x1, 8\nlw x2, 4(x1)", fault: "none" });
    r.step(); r.step();
    expect(r.getSnapshot().frame.state.last).toMatchObject({ aluResult: 12, memAddr: 12 });
  });
});

describe("lesson 6: debugging the datapath", () => {
  const first = "li x1, 4\nli x2, 6\nadd x3, x1, x2";
  const second = "jal x6, 8\nli x7, 1\nli x8, 2";
  it("regWrite stuck at 0 and aluSrc stuck at 0 both leave the first program at zero, and a healthy CPU does not", () => {
    expect(cpu(first, "regwrite-stuck-low").slice(1, 4)).toEqual([0, 0, 0]);
    expect(cpu(first, "alusrc-stuck-low").slice(1, 4)).toEqual([0, 0, 0]);
    expect(cpu(first).slice(1, 4)).toEqual([4, 6, 10]);
  });
  it("the second program separates them on x6 only", () => {
    const a = cpu(second, "alusrc-stuck-low");
    const w = cpu(second, "regwrite-stuck-low");
    expect([a[6], a[7], a[8]]).toEqual([4, 0, 0]);
    expect([w[6], w[7], w[8]]).toEqual([0, 0, 0]);
  });
});

describe("lesson 9: associativity, replacement and misses", () => {
  const t = reads(0x00, 0x20, 0x40, 0x00);
  const cfg: Partial<CacheConfig> = { size: 64, block: 16, ways: 2, policy: "lru" };
  it("2-way: 0 hits, 3 compulsory, 1 conflict, 0 capacity", () => {
    expect(cache(t, cfg)).toMatchObject({ hits: 0, misses: 4, compulsory: 3, conflict: 1, capacity: 0 });
  });
  it("the three blocks share set 0 of 2 sets", () => {
    for (const a of [0x00, 0x20, 0x40]) expect(cache(`R 0x${a.toString(16).padStart(4, "0")}`, cfg).last).toMatchObject({ index: 0 });
  });
  it("fully associative: 1 hit, 3 compulsory, no conflict", () => {
    expect(cache(t, { ...cfg, ways: 0 })).toMatchObject({ hits: 1, misses: 3, compulsory: 3, conflict: 0, capacity: 0 });
  });
  it("more ways never add misses here and never remove a compulsory one", () => {
    for (const ways of [1, 2, 4, 0]) expect(cache(t, { ...cfg, ways }).compulsory).toBe(3);
  });
  it("LRU gets 2 hits and FIFO gets 1 on A B A C A with two lines", () => {
    const tr = reads(0x00, 0x10, 0x00, 0x20, 0x00);
    const c: Partial<CacheConfig> = { size: 32, block: 16, ways: 0 };
    expect(cache(tr, { ...c, policy: "lru" })).toMatchObject({ hits: 2, misses: 3 });
    expect(cache(tr, { ...c, policy: "fifo" })).toMatchObject({ hits: 1, misses: 4 });
    expect(cache("R 0x0000", c).cfg).toMatchObject({ sets: 1, ways: 2 });
  });
});

describe("lesson 10: cache performance and design", () => {
  const amatOf = (src: string, hitTime: number, missPenalty: number) => {
    const s = cache(src, { size: 64, block: 16, ways: 1, hitTime, missPenalty });
    return cacheEngine.inspect(s).find((r) => r.name === "AMAT")!.value;
  };
  it("hit 2, penalty 50, 1 miss in 5 reads gives 12 cycles", () => {
    expect(amatOf(reads(0x00, 0x00, 0x00, 0x00, 0x00), 2, 50)).toBe("12.00 cycles");
    expect(2 + (1 / 5) * 50).toBe(12);
  });
  it("design A gives 6 cycles and design B gives 4", () => {
    expect(1 + 0.05 * 100).toBeCloseTo(6);
    expect(2 + 0.02 * 100).toBeCloseTo(4);
  });
  const writes = "W 0x0000\nW 0x0004\nW 0x0008\nW 0x000C\nR 0x0040";
  const base: Partial<CacheConfig> = { size: 64, block: 16, ways: 1, policy: "lru" };
  it("write-through plus write-allocate sends 4 writes, write-back plus write-allocate sends 1", () => {
    expect(cache(writes, { ...base, write: "through", allocate: "write-allocate" }).memWrites).toBe(4);
    expect(cache(writes, { ...base, write: "back", allocate: "write-allocate" }).memWrites).toBe(1);
  });
  it("write-back plus no-write-allocate sends all 4 writes", () => {
    expect(cache(writes, { ...base, write: "back", allocate: "no-write-allocate" }).memWrites).toBe(4);
  });
  it("0x00 and 0x40 share a line", () => {
    expect(cache("R 0x0000", base).last).toMatchObject({ index: 0 });
    expect(cache("R 0x0040", base).last).toMatchObject({ index: 0 });
  });
});

// ---- the validator rejects what the contract forbids -------------------------------------------------------
const pipe = (source: string, forwarding: boolean, branch: "stall" | "not-taken" | "1-bit" | "2-bit" = "not-taken") => {
  const { state } = simulatePipeline({ source, forwarding, branch, hazardDetection: true, fault: "none" });
  return { cycles: state.cycle, stalls: state.stats.stalls, squashed: state.stats.flushed, mispredicts: state.stats.mispredicts, retired: state.stats.retired, regs: state.regs };
};

describe("lesson 11: pipelining and data hazards", () => {
  it("four independent instructions take N + 4 = 8 cycles", () => {
    const r = pipe("addi x1, x0, 1\naddi x2, x0, 2\naddi x3, x0, 3\naddi x4, x0, 4", false);
    expect([r.cycles, r.stalls]).toEqual([8, 0]);
  });
  it("a dependent pair costs 2 stalls without forwarding, none with it, and gives the same answer", () => {
    const dep = "addi x1, x0, 5\nadd  x2, x1, x1";
    const off = pipe(dep, false), on = pipe(dep, true);
    expect([off.cycles, off.stalls, on.cycles, on.stalls]).toEqual([8, 2, 6, 0]);
    expect([off.regs[2], on.regs[2]]).toEqual([10, 10]);
  });
  it("the load-use program costs 1 stall and 9 cycles with forwarding, 12 cycles without", () => {
    const lu = "li x1, 4\nsw x1, 0(x0)\nlw x2, 0(x0)\nadd x3, x2, x2";
    const on = pipe(lu, true), off = pipe(lu, false);
    expect([on.cycles, on.stalls, off.cycles]).toEqual([9, 1, 12]);
    expect(on.regs[3]).toBe(8);
  });
});

describe("lesson 12: control hazards and branch prediction", () => {
  const notTaken = "li x1, 1\nbeq x1, x0, end\naddi x3, x0, 1\nend: nop\nnop\nnop";
  const loop6 = "li   x1, 0\nli   x2, 6\nloop: addi x1, x1, 1\nbne  x1, x2, loop\nnop\nnop";
  it("a branch that is not taken: 12 cycles with the stall policy, 10 with predict not taken, nothing squashed", () => {
    const stall = pipe(notTaken, true, "stall"), guess = pipe(notTaken, true, "not-taken");
    expect([stall.retired, stall.cycles, guess.cycles, guess.squashed, guess.mispredicts]).toEqual([6, 12, 10, 0, 0]);
  });
  it("a taken branch costs the same 2 cycles whether the pipeline stalls or guesses wrong", () => {
    const taken = "li x1, 0\nbeq x1, x0, end\naddi x3, x0, 1\nend: nop\nnop\nnop";
    expect([pipe(taken, true, "stall").cycles, pipe(taken, true, "not-taken").cycles]).toEqual([11, 11]);
  });
  it("the six-pass loop under every policy", () => {
    const by = (b: "stall" | "not-taken" | "1-bit" | "2-bit") => pipe(loop6, true, b);
    expect(by("stall").retired).toBe(16);
    expect([by("stall").cycles, by("stall").mispredicts]).toEqual([32, 0]);
    expect([by("not-taken").mispredicts, by("not-taken").squashed, by("not-taken").cycles]).toEqual([5, 10, 30]);
    for (const b of ["1-bit", "2-bit"] as const) expect([by(b).mispredicts, by(b).squashed, by(b).cycles], b).toEqual([2, 4, 24]);
  });
});

const good = LESSONS[0];
const ids = new Set(LESSONS.map((l) => l.id));
const errs = (l: Lesson) => validateLesson(l, CATALOG, ids);

describe("validateLesson", () => {
  it("accepts a real lesson", () => expect(errs(good)).toEqual([]));
  it("needs a kebab-case id, a title, a summary and 5 to 20 minutes", () => {
    expect(errs({ ...good, id: "Bad Id" }).join()).toMatch(/kebab-case/);
    expect(errs({ ...good, title: " " }).join()).toMatch(/title is empty/);
    expect(errs({ ...good, summary: "" }).join()).toMatch(/summary is empty/);
    expect(errs({ ...good, minutes: 4 }).join()).toMatch(/minutes/);
    expect(errs({ ...good, minutes: 21 }).join()).toMatch(/minutes/);
    expect(errs({ ...good, minutes: 7.5 }).join()).toMatch(/minutes/);
  });
  it("rule 1: needs closing challenges that exist, without repeats", () => {
    expect(errs({ ...good, challenges: [] }).join()).toMatch(/at least one closing challenge/);
    expect(errs({ ...good, challenges: ["no-such-challenge"] }).join()).toMatch(/does not exist/);
    expect(errs({ ...good, challenges: [good.challenges[0], good.challenges[0]] }).join()).toMatch(/twice/);
  });
  it("rule 2: needs a predict block and no lab before the first predict", () => {
    const noPredict = { ...good, blocks: good.blocks.filter((b) => b.kind !== "predict") };
    expect(errs(noPredict).join()).toMatch(/at least one predict block/);
    expect(errs(noPredict).join()).toMatch(/lab block must come after/);
    const labFirst = { ...good, blocks: [good.blocks.find((b) => b.kind === "lab")!, ...good.blocks.filter((b) => b.kind !== "lab")] };
    expect(errs(labFirst).join()).toMatch(/lab block must come after/);
  });
  it("rule 4: every concept must be covered by a closing challenge", () => {
    expect(errs({ ...good, concepts: [...good.concepts, "amat"] }).join()).toMatch(/concept "amat" is not covered/);
    expect(errs({ ...good, concepts: [] }).join()).toMatch(/at least one concept/);
  });
  it("rule 5: prerequisites must exist and not be the lesson itself", () => {
    expect(errs({ ...good, requires: ["nope"] }).join()).toMatch(/unknown lesson/);
    expect(errs({ ...good, requires: [good.id] }).join()).toMatch(/requires itself/);
  });
  it("rule 6: plain text only", () => {
    for (const body of ["<b>bold</b> text", "some **bold** text", "```\ncode\n```", "# A heading"]) {
      expect(errs({ ...good, blocks: [{ kind: "text", body }, ...good.blocks] }).join(), body).toMatch(/plain/);
    }
    expect(errs({ ...good, blocks: [{ kind: "text", body: "2 < 3 and x > 1 is fine." }, ...good.blocks] })).toEqual([]);
  });
  it("limits text blocks and rejects empty blocks and unknown labs", () => {
    expect(errs({ ...good, blocks: [{ kind: "text", body: "word ".repeat(MAX_TEXT_WORDS + 1) }, ...good.blocks] }).join()).toMatch(/words, the limit/);
    expect(errs({ ...good, blocks: [{ kind: "text", body: " " }, ...good.blocks] }).join()).toMatch(/text is empty/);
    expect(errs({ ...good, blocks: [{ kind: "code", body: "" }, ...good.blocks] }).join()).toMatch(/code is empty/);
    expect(errs({ ...good, blocks: [{ kind: "predict", question: "?", answer: "" }, ...good.blocks] }).join()).toMatch(/no answer/);
    expect(errs({ ...good, blocks: [...good.blocks.slice(0, 5), { kind: "lab", lab: "gpu" as never, task: "x" }] }).join()).toMatch(/unknown lab/);
    expect(errs({ ...good, blocks: [] }).join()).toMatch(/at least one block/);
  });
});

describe("validateLessons", () => {
  it("rejects a duplicate lesson id", () => {
    expect(validateLessons([good, good], CATALOG).join()).toMatch(/duplicate lesson id/);
  });
  it("rejects a challenge that closes two lessons", () => {
    const other = { ...LESSONS[1], challenges: [good.challenges[0], ...LESSONS[1].challenges.slice(1)] };
    expect(validateLessons([good, other], CATALOG).join()).toMatch(/already closes lesson/);
  });
  it("rejects a prerequisite cycle", () => {
    const a = { ...LESSONS[0], requires: ["alu-and-registers"] };
    const b = { ...LESSONS[1], requires: ["binary-twos-complement"] };
    expect(validateLessons([a, b], CATALOG).join()).toMatch(/prerequisite cycle: .*binary-twos-complement.*alu-and-registers/);
  });
  it("accepts a chain of prerequisites", () => {
    expect(validateLessons(LESSONS, CATALOG)).toEqual([]);
    expect(LESSONS[1].requires).toEqual(["binary-twos-complement"]);
  });
});

// ---- progress helpers --------------------------------------------------------------------------------------
describe("lesson progress", () => {
  const l = LESSONS[0];
  it("opening and revealing only add", () => {
    let p = newLessonProgress();
    p = revealPrediction(p, 5);
    p = revealPrediction(p, 3);
    p = revealPrediction(p, 5);
    expect(p).toEqual({ opened: true, predictionsRevealed: [3, 5] });
    expect(isRevealed(p, 3)).toBe(true);
    expect(isRevealed(p, 4)).toBe(false);
    expect(openLesson(p)).toBe(p);
    expect(openLesson(newLessonProgress())).toEqual({ opened: true, predictionsRevealed: [] });
  });
  it("a lesson is done only when every closing challenge is passed. Reading never counts", () => {
    const read = { opened: true, predictionsRevealed: [3, 4, 6] };
    expect(lessonStatus(l, newLessonProgress(), new Set())).toBe("new");
    expect(lessonStatus(l, read, new Set())).toBe("started");
    expect(lessonStatus(l, newLessonProgress(), new Set([l.challenges[0]]))).toBe("started");
    expect(lessonStatus(l, read, new Set([l.challenges[0]]))).toBe("started");
    expect(lessonStatus(l, newLessonProgress(), new Set(l.challenges))).toBe("done");
    expect(challengesPassed(l, new Set([l.challenges[0], "other"]))).toBe(1);
  });
  it("suggests lessons whose prerequisites are done, and never hides the rest", () => {
    const passed = new Set<string>();
    const status = (x: Lesson) => lessonStatus(x, newLessonProgress(), passed);
    expect(nextLessons(LESSONS, status).map((x) => x.id)).toEqual(["binary-twos-complement"]);
    LESSONS[0].challenges.forEach((c) => passed.add(c));
    expect(nextLessons(LESSONS, status).map((x) => x.id)).toEqual(["alu-and-registers"]);
    LESSONS[1].challenges.forEach((c) => passed.add(c));
    expect(nextLessons(LESSONS, status).map((x) => x.id)).toEqual(["loads-and-stores", "control-flow"]);
  });
});
describe("debugger lessons: every number comes from the machine", () => {
  const code = (id: string) => (LESSONS.find((l) => l.id === id)!.blocks.find((b) => b.kind === "code") as { body: string }).body;
  const vars = (...names: string[]): MemoryAsk[] => names.map((name) => ({ key: name, label: name, kind: "var", name }));
  const exit = (source: string) => {
    const t = new Trace(compile(source).program);
    t.runToEnd();
    return t.machine;
  };
  it("pointers: x is 5 and y is 15", () => {
    expect(memoryAt({ source: code("pointers-and-addresses"), line: 8, ask: vars("x", "y") })).toEqual({ x: 5, y: 15 });
  });
  it("heap: 12 bytes stay live", () => {
    expect(memoryAt({ source: code("stack-and-heap"), line: 6, ask: [{ key: "n", label: "n", kind: "bytes" }] })).toEqual({ n: 12 });
  });
  it("arrays: the loop sums to 12, and <= faults", () => {
    const source = code("arrays-and-bounds");
    expect(exit(source).fault).toBeFalsy();
    expect(memoryAt({ source, line: 8, ask: vars("sum") })).toEqual({ sum: 12 });
    expect(findBug({ source: source.replace("i < 4", "i <= 4") }).kind).toBe("array-overflow");
  });
  it("lists: the head holds 4 and four blocks stay live", () => {
    expect(memoryAt({ source: code("linked-lists"), line: 11, ask: [...vars("front"), { key: "b", label: "b", kind: "blocks" }] })).toEqual({ front: 4, b: 4 });
  });
});
