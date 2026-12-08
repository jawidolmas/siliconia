import type { BaseState, Engine, InspectorRow, SimEvent } from "../../engine/types";
import { AsmError, assemble } from "../cpu/asm";
import { DATA_WORDS, alu, control, hex, type Control } from "../cpu/engine";
import { decode, type Decoded } from "../cpu/isa";

/**
 * Classic five-stage RV32I pipeline: IF, ID, EX, MEM, WB. Cycle-accurate.
 *
 * Model (all choices are textbook, none are hidden):
 * - The register file writes in the first half of a cycle and reads in the second, so an instruction in ID sees a value written by WB in the same cycle.
 * - Branches and jumps resolve in EX. A taken branch or a jump costs two squashed instructions.
 * - With forwarding on, EX reads from EX/MEM and MEM/WB. A load followed by a user of its result stalls one cycle (load-use).
 * - With forwarding off, an instruction waits in ID until its producer has left MEM. Distance 1 costs 2 stalls, distance 2 costs 1.
 * - A store waits for load-use like any other user. Forwarding straight into the MEM stage is not modelled.
 * - Branch policies `1-bit` and `2-bit` add a branch target buffer: a table keyed by the branch PC that holds the last target and a counter. A branch not in the table is predicted not taken. A correct taken prediction costs nothing, a wrong one squashes two instructions.
 * - `hazardDetection: false` removes the interlock. The pipeline then reads stale values. It exists for find-the-bug challenges.
 */
export type BranchPolicy = "stall" | "not-taken" | "1-bit" | "2-bit";
export const isDynamic = (b: BranchPolicy) => b === "1-bit" || b === "2-bit";
export type PipelineFault = "none" | "no-forward-exmem" | "no-forward-memwb" | "no-load-use-stall" | "no-flush";
export interface PipelineConfig { source: string; forwarding: boolean; branch: BranchPolicy; hazardDetection: boolean; fault?: PipelineFault }

export type StageName = "IF" | "ID" | "EX" | "MEM" | "WB";
export const STAGES: StageName[] = ["IF", "ID", "EX", "MEM", "WB"];

/** One instruction travelling through the pipe. `seq` is its fetch order and never repeats. */
export interface Slot {
  seq: number; pc: number; word: number; text: string; d: Decoded; ctrl: Control;
  usesRs1: boolean; usesRs2: boolean;
  a: number; rb: number; b: number;
  result: number; // ALU result, or the link value for jal
  memData: number | null; wbValue: number | null;
  taken: boolean; target: number;
  /** Set at fetch: did the predictor send fetch to `predTarget`? */
  predTaken: boolean; predTarget: number;
}
/** What a stage held during the cycle that was just run. */
export interface Occupant { seq: number; pc: number; text: string }
export type StageView = { kind: "inst"; inst: Occupant } | { kind: "bubble"; reason: string };

export interface PipelineStats { retired: number; stalls: number; flushed: number; branches: number; mispredicts: number }
/** One predictor entry. `counter` is 0 or 1 for 1-bit, 0 to 3 for 2-bit. Taken when counter is at least 1 (1-bit) or 2 (2-bit). */
export interface PredEntry { counter: number; target: number }
export interface PipelineState extends BaseState {
  pc: number; regs: number[]; mem: number[]; imem: number[]; listing: string[];
  forwarding: boolean; branch: BranchPolicy; hazardDetection: boolean; fault: PipelineFault;
  error: string | null; nextSeq: number;
  /** Branch target buffer, keyed by branch PC. Empty unless the policy is dynamic. */
  predictor: Record<number, PredEntry>;
  ifid: Slot | null; idex: Slot | null; exmem: Slot | null; memwb: Slot | null;
  /** Why each latch is empty (IF/ID, ID/EX, EX/MEM, MEM/WB). Only read when the latch is null. */
  why: [string, string, string, string];
  /** What each stage held in the cycle just run, in order IF, ID, EX, MEM, WB. Null before the first step. */
  stages: StageView[] | null;
  stats: PipelineStats;
}

const MAX_CYCLES = 2000;

const isControl = (s: Slot) => s.ctrl.branch || s.ctrl.jump;
const writesReg = (s: Slot | null): s is Slot => !!s && s.ctrl.regWrite && s.d.rd !== 0;
const shamt = (d: Decoded) => (d.fmt === "I" && (d.name === "slli" || d.name === "srli" || d.name === "srai") ? d.imm & 31 : d.imm);
const view = (s: Slot | null, bubble: string): StageView => (s ? { kind: "inst", inst: { seq: s.seq, pc: s.pc, text: s.text } } : { kind: "bubble", reason: bubble });

export const pipelineEngine: Engine<PipelineState, PipelineConfig> = {
  id: "cpu-rv32i-5-stage",
  fidelity: "cycle-accurate",

  init(config) {
    const base = {
      cycle: 0, pc: 0, regs: new Array(32).fill(0), mem: new Array(DATA_WORDS).fill(0),
      forwarding: config.forwarding, branch: config.branch, hazardDetection: config.hazardDetection, fault: config.fault ?? "none",
      nextSeq: 1, ifid: null, idex: null, exmem: null, memwb: null, stages: null, why: ["start", "start", "start", "start"] as [string, string, string, string],
      predictor: {} as Record<number, PredEntry>,
      stats: { retired: 0, stalls: 0, flushed: 0, branches: 0, mispredicts: 0 },
    };
    try {
      const { words, listing } = assemble(config.source);
      return { ...base, imem: words, listing, error: words.length === 0 ? "Program is empty. Write at least one instruction." : null };
    } catch (e) {
      return { ...base, imem: [], listing: [], error: e instanceof AsmError ? e.message : String(e) };
    }
  },

  step(s) {
    const cycle = s.cycle + 1;
    const ev: SimEvent[] = [];
    const log = (component: string, kind: string, detail: string) => ev.push({ cycle, component, kind, detail });
    const stop = (detail: string): ReturnType<typeof pipelineEngine.step> => {
      log("cpu", "fault", detail);
      return { state: { ...s, cycle }, events: ev, halted: true };
    };
    if (s.error) return stop(s.error);

    const stats = { ...s.stats };
    const regs = s.regs.slice();
    let predictor = s.predictor;

    // WB: first half of the cycle, so ID below already sees the new value.
    const wb = s.memwb;
    if (wb) {
      stats.retired++;
      if (wb.ctrl.regWrite && wb.d.rd !== 0) {
        regs[wb.d.rd] = wb.wbValue!;
        log("register file", "write", `WB: ${wb.text} writes ${wb.wbValue} to x${wb.d.rd}`);
      } else {
        log("register file", "retire", `WB: ${wb.text} retires${wb.ctrl.regWrite ? " (x0 stays 0)" : ""}`);
      }
    }

    // MEM
    let memwb: Slot | null = null;
    let mem = s.mem;
    if (s.exmem) {
      const m = s.exmem;
      let memData: number | null = null;
      if (m.ctrl.memRead || m.ctrl.memWrite) {
        const addr = m.result;
        if (addr % 4 || addr < 0 || addr >= DATA_WORDS * 4) return stop(`Data address ${addr} is misaligned or outside data memory (0 to ${DATA_WORDS * 4 - 4})`);
        if (m.ctrl.memRead) {
          memData = s.mem[addr >> 2];
          log("data memory", "read", `MEM: ${m.text} reads ${memData} from address ${addr}`);
        } else {
          mem = s.mem.slice();
          mem[addr >> 2] = m.rb;
          log("data memory", "write", `MEM: ${m.text} writes ${m.rb} to address ${addr}`);
        }
      }
      memwb = { ...m, memData, wbValue: m.ctrl.memToReg ? memData : m.result };
    }

    // EX, with forwarding from the two later stages (read before this cycle's writes land).
    let exmem: Slot | null = null;
    let redirect: number | null = null;
    if (s.idex) {
      const x = s.idex;
      const fwd = (reg: number, own: number, used: boolean, name: string): number => {
        if (!used || reg === 0 || !s.forwarding) return own;
        if (writesReg(s.exmem) && s.fault !== "no-forward-exmem" && s.exmem.d.rd === reg && !s.exmem.ctrl.memRead) {
          log("forwarding unit", "forward", `EX: ${name} x${reg} = ${s.exmem.result} forwarded from EX/MEM (${s.exmem.text})`);
          return s.exmem.result;
        }
        if (writesReg(s.memwb) && s.fault !== "no-forward-memwb" && s.memwb.d.rd === reg) {
          const v = s.memwb.ctrl.memToReg ? s.memwb.memData! : s.memwb.result;
          log("forwarding unit", "forward", `EX: ${name} x${reg} = ${v} forwarded from MEM/WB (${s.memwb.text})`);
          return v;
        }
        return own;
      };
      const a = fwd(x.d.rs1, x.a, x.usesRs1, "rs1");
      const rb = fwd(x.d.rs2, x.rb, x.usesRs2, "rs2");
      const imm = shamt(x.d);
      const b = x.ctrl.aluSrc ? imm : rb;
      const aluOut = alu(x.ctrl.aluOp, a, b);
      let taken = x.ctrl.jump;
      if (x.ctrl.branch) taken = x.d.name === "beq" ? a === rb : x.d.name === "bne" ? a !== rb : x.d.name === "blt" ? a < rb : a >= rb;
      const target = x.pc + imm;
      if (x.ctrl.aluOp !== "none" && !x.ctrl.branch) log("alu", "alu", `EX: ${x.text}: ALU ${x.ctrl.aluOp}(${a}, ${b}) = ${aluOut}`);
      if (x.ctrl.branch) log("alu", "branch", `EX: ${x.text}: compare ${a} and ${rb}, branch ${taken ? `taken to ${target}` : "not taken"}`);
      if (x.ctrl.jump) log("alu", "branch", `EX: ${x.text}: jump to ${target}`);
      exmem = { ...x, a, rb, b, result: x.ctrl.jump ? x.pc + 4 : aluOut, taken, target };
      if (isControl(x)) {
        stats.branches++;
        const actualNext = taken ? target : x.pc + 4;
        const predictedNext = x.predTaken ? x.predTarget : x.pc + 4;
        if (actualNext !== predictedNext) {
          redirect = actualNext;
          if (s.branch !== "stall") stats.mispredicts++;
          if (s.branch !== "stall") log("branch predictor", "mispredict", `EX: ${x.text} was ${x.predTaken ? "predicted taken" : "predicted not taken"} but ${taken ? "is taken" : "is not taken"}`);
        } else if (x.predTaken) {
          log("branch predictor", "predict", `EX: ${x.text} was predicted taken and is taken, no penalty`);
        }
        if (isDynamic(s.branch)) {
          const old = predictor[x.pc];
          const max = s.branch === "1-bit" ? 1 : 3;
          const start = s.branch === "1-bit" ? (taken ? 1 : 0) : taken ? 2 : 1;
          const counter = old ? Math.max(0, Math.min(max, old.counter + (taken ? 1 : -1))) : start;
          predictor = { ...predictor, [x.pc]: { counter, target } };
          log("branch predictor", "update", `EX: table entry for PC ${x.pc} is now ${counter} (${taken ? "taken" : "not taken"} seen)`);
        }
      }
    }

    // ID: hazard detection, then register read. Skipped when EX redirects: the instruction in ID is on the wrong path and is squashed below.
    let idex: Slot | null = null;
    let ifid = s.ifid;
    let stalled = false;
    if (s.ifid && (redirect === null || s.fault === "no-flush")) {
      const i = s.ifid;
      const hits = (p: Slot | null) => writesReg(p) && ((i.usesRs1 && i.d.rs1 === p.d.rd) || (i.usesRs2 && i.d.rs2 === p.d.rd));
      if (s.hazardDetection) {
        if (s.forwarding) stalled = s.fault !== "no-load-use-stall" && !!s.idex && s.idex.ctrl.memRead && hits(s.idex);
        else stalled = hits(s.idex) || hits(s.exmem);
      }
      if (stalled) {
        stats.stalls++;
        const prod = (hits(s.idex) ? s.idex : s.exmem) as Slot;
        const why = s.forwarding ? `load-use: ${prod.text} has not read memory yet` : `${prod.text} has not written its result yet`;
        log("hazard unit", "stall", `ID: ${i.text} waits one cycle (${why})`);
      } else {
        const a = i.usesRs1 ? regs[i.d.rs1] : 0;
        const rb = i.usesRs2 ? regs[i.d.rs2] : 0;
        idex = { ...i, a, rb };
        if (i.usesRs1 || i.usesRs2) log("register file", "read", `ID: ${i.text} reads ${i.usesRs1 ? `x${i.d.rs1}=${a}` : ""}${i.usesRs1 && i.usesRs2 ? ", " : ""}${i.usesRs2 ? `x${i.d.rs2}=${rb}` : ""}`);
      }
    }

    // IF
    let pc = s.pc;
    let fetched: Slot | null = null;
    let nextSeq = s.nextSeq;
    const idx = s.pc >> 2;
    const inRange = s.pc % 4 === 0 && idx >= 0 && idx < s.imem.length;
    const blocker = s.branch === "stall" ? [s.ifid, s.idex].find((x): x is Slot => !!x && isControl(x)) : undefined;
    let whyIf = "end of program";
    if (stalled) {
      // PC and IF/ID freeze while a bubble goes into EX.
    } else if (blocker) {
      whyIf = "waiting for branch";
      log("hazard unit", "stall", `IF: fetch held until ${blocker.text} resolves`);
    } else if (inRange) {
      const word = s.imem[idx];
      const d = decode(word)!;
      fetched = { seq: nextSeq++, pc: s.pc, word: d.word, text: s.listing[idx], d, ctrl: control(d),
        usesRs1: d.fmt !== "JAL" && d.fmt !== "LUI", usesRs2: d.fmt === "R" || d.fmt === "SW" || d.fmt === "B",
        a: 0, rb: 0, b: 0, result: 0, memData: null, wbValue: null, taken: false, target: 0, predTaken: false, predTarget: 0 };
      pc = s.pc + 4;
      const hit = isDynamic(s.branch) ? s.predictor[s.pc] : undefined;
      if (hit && hit.counter >= (s.branch === "1-bit" ? 1 : 2)) {
        fetched.predTaken = true;
        fetched.predTarget = hit.target;
        pc = hit.target;
        log("branch predictor", "predict", `IF: table says ${fetched.text} is taken (counter ${hit.counter}), fetch continues at ${hit.target}`);
      }
      log("pc, instruction memory", "fetch", `IF: fetch ${fetched.text} (${hex(word)}) at PC ${hex(s.pc)}`);
    }
    // While ID stalls, IF keeps showing the next instruction (same seq each cycle) because it was not consumed.
    const peek: Slot | null = stalled && inRange ? ({ seq: nextSeq, pc: s.pc, text: s.listing[idx] } as Slot) : null;
    const ifStage: StageView = stalled ? view(peek, "end of program") : view(fetched, whyIf);
    if (!stalled) ifid = fetched;
    let whyIfid = whyIf;
    let whyIdex = stalled ? "stall" : s.why[0];

    // A taken branch or jump in EX squashes the two younger instructions.
    if (redirect !== null && s.fault === "no-flush") { pc = redirect; } else if (redirect !== null) {
      const kills = [s.ifid, fetched].filter((x): x is Slot => !!x);
      stats.flushed += kills.length;
      idex = null;
      ifid = null;
      pc = redirect;
      whyIfid = "flushed";
      whyIdex = "flushed";
      log("hazard unit", "flush", `Flush: ${s.idex!.text} sends PC to ${redirect}. ${kills.length} fetched instruction${kills.length === 1 ? "" : "s"} squashed`);
    }

    const stages: StageView[] = [ifStage, view(s.ifid, s.why[0]), view(s.idex, s.why[1]), view(s.exmem, s.why[2]), view(s.memwb, s.why[3])];
    const why: [string, string, string, string] = [stalled ? s.why[0] : whyIfid, whyIdex, s.idex ? "" : s.why[1], s.exmem ? "" : s.why[2]];

    const next: PipelineState = { ...s, cycle, pc, regs, mem, ifid, idex, exmem, memwb, nextSeq, stages, stats, why, predictor };
    const empty = !ifid && !idex && !exmem && !memwb;
    const done = empty && (pc % 4 !== 0 || pc >> 2 >= s.imem.length || pc < 0);
    const limit = cycle >= MAX_CYCLES;
    if (done) log("cpu", "halt", "Program finished: the pipeline is empty and PC is past the last instruction");
    else if (limit) log("cpu", "halt", `Stopped after ${MAX_CYCLES} cycles (possible infinite loop)`);
    return { state: next, events: ev, halted: done || limit };
  },

  inspect(s) {
    const rows: InspectorRow[] = [
      { group: "Processor", name: "PC", value: `${hex(s.pc)} (${s.pc})` },
      { group: "Processor", name: "cycles", value: String(s.cycle) },
      { group: "Processor", name: "instructions retired", value: String(s.stats.retired) },
      { group: "Processor", name: "CPI", value: s.stats.retired ? (s.cycle / s.stats.retired).toFixed(2) : "n/a" },
      { group: "Processor", name: "stall cycles", value: String(s.stats.stalls) },
      { group: "Processor", name: "squashed instructions", value: String(s.stats.flushed) },
      { group: "Processor", name: "branches / mispredicted", value: `${s.stats.branches} / ${s.stats.mispredicts}` },
      { group: "Configuration", name: "forwarding", value: s.forwarding ? "on" : "off" },
      { group: "Configuration", name: "control hazards", value: ({ stall: "stall until resolved", "not-taken": "predict not taken, flush on taken", "1-bit": "1-bit predictor with target buffer", "2-bit": "2-bit predictor with target buffer" } as const)[s.branch] },
      { group: "Configuration", name: "hazard detection", value: s.hazardDetection ? "on" : "OFF (stale values possible)" },
    ];
    s.stages?.forEach((v, i) => rows.push({ group: "Stages (last cycle)", name: STAGES[i], value: v.kind === "inst" ? v.inst.text : `bubble (${v.reason})` }));
    Object.entries(s.predictor).forEach(([pc, e]) => rows.push({ group: "Predictor table", name: `branch at PC ${pc}`, value: `counter ${e.counter}, target ${e.target}` }));
    s.regs.forEach((v, i) => { if (v !== 0) rows.push({ group: "Registers (non-zero)", name: `x${i}`, value: `${v} (${hex(v)})` }); });
    s.mem.forEach((v, i) => { if (v !== 0) rows.push({ group: "Data memory (non-zero)", name: `[${i * 4}]`, value: `${v} (${hex(v)})` }); });
    return rows;
  },
};