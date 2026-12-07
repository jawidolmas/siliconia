import type { BaseState, Engine, InspectorRow, SimEvent } from "../../engine/types";
import { AsmError, assemble } from "./asm";
import { decode, type Decoded } from "./isa";

export type FaultId =
  | "none"
  | "regwrite-stuck-low"
  | "alusrc-stuck-low"
  | "memwrite-stuck-low"
  | "memtoreg-stuck-low"
  | "branch-inverted"
  | "alu-sub-as-add";
export interface CpuConfig { source: string; fault: FaultId }

export interface Control {
  regWrite: boolean; aluSrc: boolean; memRead: boolean; memWrite: boolean;
  memToReg: boolean; branch: boolean; jump: boolean; aluOp: string;
}
export interface Trace {
  pc: number; word: number; text: string; name: string;
  rd: number; rs1: number; rs2: number; imm: number; ctrl: Control;
  usesRs1: boolean; usesRs2: boolean;
  a: number; rb: number; b: number; aluResult: number;
  memAddr: number | null; memData: number | null;
  wbValue: number | null; wrote: boolean; taken: boolean; nextPc: number; faults: string[];
}
export interface CpuState extends BaseState {
  pc: number; regs: number[]; mem: number[]; imem: number[]; listing: string[];
  fault: FaultId; error: string | null; last: Trace | null;
}

export const DATA_WORDS = 64;
const MAX_CYCLES = 500;
const ALU_OF: Record<string, string> = { addi: "add", slti: "slt", sltiu: "sltu", xori: "xor", ori: "or", andi: "and", slli: "sll", srli: "srl", srai: "sra" };
export const hex = (n: number, w = 8) => "0x" + (n >>> 0).toString(16).padStart(w, "0");

export const SAMPLE = `# Sum 1..5, then store and reload the result
addi x1, x0, 5
addi x2, x0, 0
loop:
add  x2, x2, x1
addi x1, x1, -1
bne  x1, x0, loop
sw   x2, 0(x0)
lw   x3, 0(x0)
`;

export function control(d: Decoded): Control {
  const c: Control = { regWrite: false, aluSrc: false, memRead: false, memWrite: false, memToReg: false, branch: false, jump: false, aluOp: "none" };
  switch (d.fmt) {
    case "R": return { ...c, regWrite: true, aluOp: d.name };
    case "I": return { ...c, regWrite: true, aluSrc: true, aluOp: ALU_OF[d.name] };
    case "LW": return { ...c, regWrite: true, aluSrc: true, memRead: true, memToReg: true, aluOp: "add" };
    case "SW": return { ...c, aluSrc: true, memWrite: true, aluOp: "add" };
    case "B": return { ...c, branch: true, aluOp: "sub" };
    case "JAL": return { ...c, regWrite: true, jump: true };
    case "LUI": return { ...c, regWrite: true, aluSrc: true, aluOp: "lui" };
  }
}

export function alu(op: string, a: number, b: number): number {
  switch (op) {
    case "add": return (a + b) | 0;
    case "sub": return (a - b) | 0;
    case "and": return a & b;
    case "or": return a | b;
    case "xor": return a ^ b;
    case "sll": return a << (b & 31);
    case "srl": return (a >>> (b & 31)) | 0;
    case "sra": return a >> (b & 31);
    case "slt": return a < b ? 1 : 0;
    case "sltu": return a >>> 0 < b >>> 0 ? 1 : 0;
    case "lui": return b;
    default: return 0;
  }
}

export const cpuEngine: Engine<CpuState, CpuConfig> = {
  id: "cpu-rv32i-single-cycle",
  fidelity: "cycle-accurate",

  init(config) {
    const base = { cycle: 0, pc: 0, regs: new Array(32).fill(0), mem: new Array(DATA_WORDS).fill(0), fault: config.fault, last: null };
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
    const stop = (detail: string, kind = "fault"): ReturnType<typeof cpuEngine.step> => {
      ev.push({ cycle, component: "cpu", kind, detail });
      return { state: { ...s, cycle }, events: ev, halted: true };
    };
    if (s.error) return stop(s.error);
    const idx = s.pc >> 2;
    if (s.pc % 4 || idx < 0 || idx >= s.imem.length) return stop(`PC ${hex(s.pc)} is outside the program`);
    const word = s.imem[idx];
    const d = decode(word);
    if (!d) return stop(`Illegal instruction ${hex(word)} at PC ${hex(s.pc)}`);

    const text = s.listing[idx];
    const ctrl = control(d);
    const faults: string[] = [];
    if (s.fault === "regwrite-stuck-low" && ctrl.regWrite) { ctrl.regWrite = false; faults.push("regWrite stuck at 0"); }
    if (s.fault === "alusrc-stuck-low" && ctrl.aluSrc) { ctrl.aluSrc = false; faults.push("aluSrc stuck at 0"); }
    if (s.fault === "memwrite-stuck-low" && ctrl.memWrite) { ctrl.memWrite = false; faults.push("memWrite stuck at 0"); }
    if (s.fault === "memtoreg-stuck-low" && ctrl.memToReg) { ctrl.memToReg = false; faults.push("memToReg stuck at 0"); }
    // Branches also carry aluOp "sub", but their decision does not read the ALU result, so the fault only matters for real subtracts.
    if (s.fault === "alu-sub-as-add" && ctrl.aluOp === "sub" && !ctrl.branch) { ctrl.aluOp = "add"; faults.push("ALU subtract acts as add"); }

    ev.push({ cycle, component: "pc, instruction memory", kind: "fetch", detail: `Fetch ${hex(word)} from instruction memory at PC ${hex(s.pc)}` });
    const sig = `regWrite=${+ctrl.regWrite} aluSrc=${+ctrl.aluSrc} memRead=${+ctrl.memRead} memWrite=${+ctrl.memWrite} branch=${+ctrl.branch}`;
    ev.push({ cycle, component: "decoder, control", kind: "decode", detail: `Decode "${text}" as ${d.name}. Control: ${sig}` });

    const usesRs1 = d.fmt !== "JAL" && d.fmt !== "LUI";
    const usesRs2 = d.fmt === "R" || d.fmt === "SW" || d.fmt === "B";
    const a = usesRs1 ? s.regs[d.rs1] : 0;
    const rb = usesRs2 || d.fmt === "B" ? s.regs[d.rs2] : 0;
    if (usesRs1 || usesRs2) ev.push({ cycle, component: "register file", kind: "read", detail: `Read ${usesRs1 ? `x${d.rs1}=${a}` : ""}${usesRs1 && usesRs2 ? ", " : ""}${usesRs2 ? `x${d.rs2}=${rb}` : ""}` });

    const imm = d.fmt === "I" && (d.name === "slli" || d.name === "srli" || d.name === "srai") ? d.imm & 31 : d.imm;
    const b = ctrl.aluSrc ? imm : rb;
    const aluResult = alu(ctrl.aluOp, a, b);
    if (ctrl.aluOp !== "none") ev.push({ cycle, component: "alu", kind: "alu", detail: `ALU ${ctrl.aluOp}(${a}, ${b}) = ${aluResult}${ctrl.aluSrc ? ` (second operand is the immediate)` : ""}` });

    let taken = ctrl.jump;
    if (ctrl.branch) {
      taken = d.name === "beq" ? a === rb : d.name === "bne" ? a !== rb : d.name === "blt" ? a < rb : a >= rb;
      if (s.fault === "branch-inverted") { taken = !taken; faults.push("branch condition inverted"); }
    }

    let memAddr: number | null = null;
    let memData: number | null = null;
    const mem = ctrl.memWrite ? s.mem.slice() : s.mem;
    if (ctrl.memRead || ctrl.memWrite) {
      memAddr = aluResult;
      if (memAddr % 4 || memAddr < 0 || memAddr >= DATA_WORDS * 4) return stop(`Data address ${memAddr} is misaligned or outside data memory (0 to ${DATA_WORDS * 4 - 4})`);
      if (ctrl.memRead) {
        memData = s.mem[memAddr >> 2];
        ev.push({ cycle, component: "data memory", kind: "read", detail: `Read ${memData} from data memory address ${memAddr}` });
      } else {
        memData = rb;
        mem[memAddr >> 2] = rb;
        ev.push({ cycle, component: "data memory", kind: "write", detail: `Write ${rb} to data memory address ${memAddr}` });
      }
    } else if (d.fmt === "SW") {
      ev.push({ cycle, component: "data memory", kind: "fault", detail: `memWrite is 0, so data memory was NOT updated${faults.length ? " (injected fault)" : ""}` });
    }

    const wbValue = ctrl.jump ? s.pc + 4 : ctrl.memToReg ? memData : aluResult;
    const regs = s.regs.slice();
    let wrote = false;
    const wantsWrite = d.fmt !== "SW" && d.fmt !== "B";
    if (ctrl.regWrite && d.rd !== 0) {
      regs[d.rd] = wbValue!;
      wrote = true;
      ev.push({ cycle, component: "register file", kind: "write", detail: `Write ${wbValue} to x${d.rd}` });
    } else if (ctrl.regWrite) {
      ev.push({ cycle, component: "register file", kind: "write", detail: `regWrite is 1 but x0 is hardwired to 0, write ignored` });
    } else if (wantsWrite) {
      ev.push({ cycle, component: "register file", kind: "fault", detail: `regWrite is 0, so x${d.rd} was NOT updated${faults.length ? " (injected fault)" : ""}` });
    }

    const nextPc = taken ? s.pc + imm : s.pc + 4;
    ev.push({ cycle, component: "pc", kind: "pc", detail: ctrl.branch ? `Branch ${taken ? "taken" : "not taken"}, PC becomes ${nextPc}` : ctrl.jump ? `Jump, PC becomes ${nextPc}` : `PC advances to ${nextPc}` });
    for (const f of faults) ev.push({ cycle, component: "control", kind: "fault", detail: `Injected fault: ${f}` });

    const last: Trace = { pc: s.pc, word: d.word, text, name: d.name, rd: d.rd, rs1: d.rs1, rs2: d.rs2, imm, ctrl, usesRs1, usesRs2, a, rb, b, aluResult, memAddr, memData, wbValue: ctrl.regWrite ? wbValue : null, wrote, taken, nextPc, faults };
    const done = nextPc >> 2 >= s.imem.length || nextPc < 0;
    if (done) ev.push({ cycle, component: "cpu", kind: "halt", detail: "Program finished: PC ran past the last instruction" });
    const limit = cycle >= MAX_CYCLES;
    if (limit && !done) ev.push({ cycle, component: "cpu", kind: "halt", detail: `Stopped after ${MAX_CYCLES} instructions (possible infinite loop)` });
    return { state: { ...s, cycle, pc: nextPc, regs, mem, last }, events: ev, halted: done || limit };
  },

  inspect(s) {
    const rows: InspectorRow[] = [
      { group: "Processor", name: "PC", value: `${hex(s.pc)} (${s.pc})` },
      { group: "Processor", name: "instructions run", value: String(s.cycle) },
    ];
    const t = s.last;
    if (t) {
      rows.push(
        { group: "Last instruction", name: "assembly", value: t.text },
        { group: "Last instruction", name: "machine code", value: hex(t.word) },
        { group: "Last instruction", name: "binary", value: (t.word >>> 0).toString(2).padStart(32, "0").replace(/(.{8})(?=.)/g, "$1 ") },
        { group: "Last instruction", name: "rd / rs1 / rs2", value: `x${t.rd} / x${t.rs1} / x${t.rs2}` },
        { group: "Last instruction", name: "immediate", value: String(t.imm) },
      );
      const c = t.ctrl;
      (["regWrite", "aluSrc", "memRead", "memWrite", "memToReg", "branch", "jump"] as const).forEach((k) =>
        rows.push({ group: "Control signals", name: k, value: String(+c[k]) }));
      rows.push({ group: "Control signals", name: "aluOp", value: c.aluOp });
      rows.push(
        { group: "Datapath", name: "ALU input A", value: String(t.a) },
        { group: "Datapath", name: "ALU input B", value: String(t.b) },
        { group: "Datapath", name: "ALU result", value: String(t.aluResult) },
      );
      if (t.faults.length) rows.push({ group: "Injected faults", name: "active", value: t.faults.join(", ") });
    }
    s.regs.forEach((v, i) => { if (v !== 0) rows.push({ group: "Registers (non-zero)", name: `x${i}`, value: `${v} (${hex(v)})` }); });
    s.mem.forEach((v, i) => { if (v !== 0) rows.push({ group: "Data memory (non-zero)", name: `[${i * 4}]`, value: `${v} (${hex(v)})` }); });
    return rows;
  },
};