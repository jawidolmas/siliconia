import { describe, expect, it } from "vitest";
import type { Engine, BaseState } from "../engine/types";
import { CACHE_SAMPLES } from "./cache/samples";
import { cacheEngine, DEFAULT_CONFIG } from "./cache/cacheEngine";
import { cpuEngine } from "./cpu/engine";
import { CPU_SAMPLES } from "./cpu/samples";
import { pipelineEngine } from "./pipeline/engine";
import { PIPELINE_DEFAULT } from "./pipeline/PipelineSetup";
import { PIPELINE_SAMPLES } from "./pipeline/samples";
import { ramEngine } from "./ram/ramEngine";
import { RAM_SAMPLES } from "./ram/samples";

/** Runs a lab to the end. Fails if the input does not load or if it never stops. */
function run<S extends BaseState & { error: string | null }, C>(engine: Engine<S, C>, config: C): S {
  let s = engine.init(config);
  expect(s.error, "the sample loads").toBeNull();
  for (let i = 0; i < 3000; i++) {
    const r = engine.step(s);
    s = r.state;
    expect(s.error, "no error while running").toBeNull();
    if (r.halted) return s;
  }
  throw new Error("the sample never stopped");
}

const lists = { CPU_SAMPLES, PIPELINE_SAMPLES, CACHE_SAMPLES, RAM_SAMPLES };

describe("sample lists", () => {
  for (const [name, list] of Object.entries(lists)) {
    it(`${name}: several samples, each with a different id, title and text`, () => {
      expect(list.length).toBeGreaterThanOrEqual(4);
      expect(new Set(list.map((s) => s.id)).size).toBe(list.length);
      expect(new Set(list.map((s) => s.title)).size).toBe(list.length);
      expect(new Set(list.map((s) => s.source.trim())).size === list.length || name === "CACHE_SAMPLES").toBe(true);
      for (const s of list) { expect(s.note.length, s.id).toBeGreaterThan(10); expect(s.source.trim().length, s.id).toBeGreaterThan(10); }
    });
  }
});

describe("every sample runs to the end on its lab", () => {
  for (const s of CPU_SAMPLES) it(`CPU: ${s.title}`, () => { expect(run(cpuEngine, { source: s.source, fault: "none" }).cycle).toBeGreaterThan(3); });
  for (const s of PIPELINE_SAMPLES) it(`Pipeline: ${s.title}`, () => { expect(run(pipelineEngine, { ...PIPELINE_DEFAULT, source: s.source }).cycle).toBeGreaterThan(3); });
  for (const s of CACHE_SAMPLES) it(`Cache: ${s.title}`, () => { expect(run(cacheEngine, { ...DEFAULT_CONFIG, ...s.patch, source: s.source }).cycle).toBeGreaterThan(3); });
  for (const s of RAM_SAMPLES) it(`RAM: ${s.title}`, () => { expect(run(ramEngine, { kind: "dram", ...s.patch, source: s.source }).cycle).toBeGreaterThan(2); });
});

describe("the samples teach what their notes say", () => {
  const cpu = (id: string) => run(cpuEngine, { source: CPU_SAMPLES.find((s) => s.id === id)!.source, fault: "none" });
  it("sum: x2 ends at 15", () => { expect(cpu("sum").regs[2]).toBe(15); });
  it("wrap: x3 wraps to the most negative number, slt says 1 and sltu says 0", () => {
    const r = cpu("wrap").regs;
    expect(r[3] | 0).toBe(-2147483648);
    expect([r[4], r[5]]).toEqual([1, 0]);
  });
  it("array: x4 ends at 10", () => { expect(cpu("array").regs[4]).toBe(10); });
  it("divide: 20 / 3 is 6, remainder 2", () => { const r = cpu("divide").regs; expect([r[3], r[1]]).toEqual([6, 2]); });
  it("logic: and, or, xor, shifts", () => {
    const r = cpu("logic").regs.map((x) => x | 0);
    expect([r[3], r[4], r[5], r[6], r[7], r[9], r[10]]).toEqual([8, 14, 6, 48, 6, -4, 15]);
  });
  const pipe = (id: string, patch = {}) => run(pipelineEngine, { ...PIPELINE_DEFAULT, ...patch, source: PIPELINE_SAMPLES.find((s) => s.id === id)!.source });
  it("a chain of adds needs stalls without forwarding and none with it", () => {
    expect(pipe("chain", { forwarding: false }).cycle).toBeGreaterThan(pipe("chain", { forwarding: true }).cycle);
  });
  it("load-use costs a cycle that a program without hazards does not", () => {
    expect(pipe("loaduse").cycle - 5).toBeGreaterThan(pipe("free").cycle - 5);
  });
  const cache = (id: string) => { const s = CACHE_SAMPLES.find((x) => x.id === id)!; return run(cacheEngine, { ...DEFAULT_CONFIG, ...s.patch, source: s.source }); };
  it("conflict: every read misses in a direct-mapped cache, and only the first two with 2 ways", () => {
    expect(cache("conflict").hits).toBe(0);
    expect(cache("assoc").misses).toBe(2);
  });
  it("spatial: one miss in four", () => { const c = cache("spatial"); expect([c.misses, c.hits]).toEqual([4, 12]); });
  it("temporal: three misses, the rest hit", () => { const c = cache("temporal"); expect([c.misses, c.hits]).toEqual([3, 9]); });
  it("capacity: with LRU the second pass misses too", () => { const c = cache("capacity"); expect(c.hits).toBe(0); expect(c.capacity).toBeGreaterThan(0); });
  const ram = (id: string) => { const s = RAM_SAMPLES.find((x) => x.id === id)!; return run(ramEngine, { kind: "dram", ...s.patch, source: s.source }); };
  it("forget: the DRAM row is lost, refresh and SRAM keep it", () => {
    expect(ram("forget").lost[5]).toBe(true);
    expect(ram("refresh").lost[5]).toBe(false);
    expect(ram("sram").lost[9]).toBe(false);
  });
});
