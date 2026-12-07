import { Runner } from "../engine/runner";
import type { BaseState, Engine } from "../engine/types";
import { cpuEngine, type FaultId } from "../labs/cpu/engine";
import { ramEngine, SAMPLE as RAM_SAMPLE, RETENTION, WORDS } from "../labs/ram/ramEngine";
import { cacheEngine, DEFAULT_CONFIG, hex as hexAddr } from "../labs/cache/cacheEngine";

/**
 * Every animation on the landing page replays frames recorded from the lab's own engines. Nothing here is drawn from
 * made-up numbers, and `landing.test.ts` checks the facts the page states.
 */
function record<S extends BaseState, C>(engine: Engine<S, C>, config: C, max = 300): S[] {
  const r = new Runner(engine, config);
  const out: S[] = [r.getSnapshot().frame.state];
  for (let i = 0; i < max; i++) {
    r.step();
    const f = r.getSnapshot().frame;
    out.push(f.state);
    if (f.halted) break; // the engine marks the frame of the last instruction as halted
  }
  return out;
}

/* ---------- CPU ---------- */
export const CPU_SOURCE = `addi x1, x0, 3
addi x2, x0, 0
loop:
add  x2, x2, x1
addi x1, x1, -1
bne  x1, x0, loop
sw   x2, 0(x0)
lw   x3, 0(x0)
`;

export interface CpuFrame {
  text: string; pc: number; regs: [number, number, number]; changed: number | null;
  stages: { pc: boolean; regs: boolean; alu: boolean; mem: boolean; wb: boolean };
  signals: { name: string; on: boolean }[]; alu: number | null; taken: boolean;
}

export function cpuFrames(): CpuFrame[] {
  const states = record(cpuEngine, { source: CPU_SOURCE, fault: "none" as FaultId });
  return states.map((s) => {
    const t = s.last;
    const regs: [number, number, number] = [s.regs[1], s.regs[2], s.regs[3]];
    if (!t) {
      return { text: "reset", pc: 0, regs, changed: null, stages: { pc: false, regs: false, alu: false, mem: false, wb: false }, signals: SIGNALS.map((name) => ({ name, on: false })), alu: null, taken: false };
    }
    const c = t.ctrl;
    const on: Record<string, boolean> = { regWrite: c.regWrite, aluSrc: c.aluSrc, memRead: c.memRead, memWrite: c.memWrite, memToReg: c.memToReg, branch: c.branch };
    return {
      text: t.text, pc: t.pc, regs, changed: t.wrote && t.rd >= 1 && t.rd <= 3 ? t.rd - 1 : null,
      stages: { pc: true, regs: t.usesRs1 || t.usesRs2, alu: true, mem: c.memRead || c.memWrite, wb: c.regWrite },
      signals: SIGNALS.map((name) => ({ name, on: on[name] })), alu: t.aluResult, taken: t.taken,
    };
  });
}
const SIGNALS = ["regWrite", "aluSrc", "memRead", "memWrite", "memToReg", "branch"];

/* ---------- RAM ---------- */
export interface RamFrame {
  op: string; wordLine: number | null; cells: number[]; written: boolean[]; lost: boolean[]; age: number[]; note: string;
}

export function ramFrames(): RamFrame[] {
  const states = record(ramEngine, { kind: "dram" as const, source: RAM_SAMPLE });
  return states.map((s) => {
    const t = s.last;
    if (!t) return { op: "idle", wordLine: null, cells: s.cells, written: s.written, lost: s.lost, age: s.age, note: "16 words, 8 bits each" };
    let note = "";
    if (t.decayed.length) note = `row ${t.decayed.map((d) => d.toString(16).toUpperCase()).join(", ")} leaked away`;
    else if (t.op.kind === "W") note = `row ${t.op.addr.toString(16).toUpperCase()} stores 0x${t.op.data.toString(16).toUpperCase().padStart(2, "0")}`;
    else if (t.op.kind === "R") note = t.corrupted ? "stored value had decayed" : `read 0x${(t.read ?? 0).toString(16).toUpperCase().padStart(2, "0")}`;
    else if (t.op.kind === "REFRESH") note = "every row recharged";
    else note = "waiting, charge is leaking";
    return { op: t.op.kind === "NOP" ? "NOP" : t.op.text, wordLine: t.wordLine, cells: s.cells, written: s.written, lost: s.lost, age: s.age, note };
  });
}
export const RAM_RETENTION = RETENTION;
export const RAM_WORDS = WORDS;

/* ---------- Cache ---------- */
export interface CacheFrame {
  design: string; sets: number; ways: number; bits: { tag: number; index: number; offset: number };
  lines: { valid: boolean; tag: number }[][];
  access: string; addr: number | null; split: { tag: number; index: number; offset: number } | null;
  hit: boolean | null; missKind: string | null; hits: number; misses: number;
}

export function cacheFrames(): CacheFrame[] {
  const out: CacheFrame[] = [];
  for (const [ways, design] of [[1, "Direct-mapped"], [2, "2-way set associative"]] as const) {
    for (const s of record(cacheEngine, { ...DEFAULT_CONFIG, ways })) {
      const t = s.last;
      out.push({
        design, sets: s.cfg.sets, ways: s.cfg.ways,
        bits: { tag: s.cfg.tagBits, index: s.cfg.indexBits, offset: s.cfg.offsetBits },
        lines: s.sets.map((set) => set.map((l) => ({ valid: l.valid, tag: l.tag }))),
        access: t ? t.access.text : "idle", addr: t ? t.access.addr : null,
        split: t ? { tag: t.tag, index: t.index, offset: t.offset } : null,
        hit: t ? t.hit : null, missKind: t ? t.missKind : null, hits: s.hits, misses: s.misses,
      });
    }
  }
  return out;
}
export { hexAddr };
