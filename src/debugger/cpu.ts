import type { Control, CpuState, Trace as Datapath } from "../labs/cpu/engine";
import { decode } from "./isa";
import { alu, type StepRecord } from "./machine";

export interface CpuView {
  state: CpuState;
  /** The value written back did not come from the ALU or data memory. */
  direct: boolean;
  /** What the single-cycle drawing cannot show for this instruction. */
  note: string | null;
}

const ALU_OF: Record<string, string> = { addi: "add", slti: "slt", sltiu: "sltu", xori: "xor", ori: "or", andi: "and", slli: "sll", srli: "srl", srai: "sra" };
const IDLE: Control = { regWrite: false, aluSrc: false, memRead: false, memWrite: false, memToReg: false, branch: false, jump: false, aluOp: "none" };

/**
 * One executed instruction, in the shape the CPU lab's datapath draws. Values come from the record and from the
 * registers as they were before it ran. `regs` are the registers right after it. Null when the instruction faulted.
 */
export function cpuView(r: StepRecord, regs: ArrayLike<number>): CpuView | null {
  const d = r.fault && r.fault.kind !== "step-limit" ? null : decode(r.word);
  if (!d) return null;
  const before = Array.from(regs);
  if (r.reg) before[r.reg.reg] = r.reg.before;
  const load = d.fmt === "LOAD", store = d.fmt === "STORE", branch = d.fmt === "B", jump = d.fmt === "JAL" || d.fmt === "JALR";
  const usesRs1 = !["LUI", "AUIPC", "JAL", "ECALL"].includes(d.fmt);
  const usesRs2 = d.fmt === "R" || store || branch;
  const aluOp = d.fmt === "R" ? d.name : d.fmt === "I" || d.fmt === "SHIFT" ? ALU_OF[d.name] : load || store || d.fmt === "JALR" ? "add" : branch ? "sub" : "none";
  const aluSrc = d.fmt === "I" || d.fmt === "SHIFT" || load || store || d.fmt === "JALR";
  const ctrl: Control = d.fmt === "ECALL" ? IDLE : { regWrite: !store && !branch, aluSrc, memRead: load, memWrite: store, memToReg: load, branch, jump, aluOp };
  const a = usesRs1 ? before[d.rs1] : 0, rb = usesRs2 ? before[d.rs2] : 0;
  const b = aluSrc ? d.imm : rb;
  const written = r.reg ? r.reg.after : null;
  const note = d.fmt === "ECALL" ? "Environment call: the simulated runtime does the work, not the datapath."
    : jump ? "The return address (PC + 4) is written back. The drawing has no path for it."
    : d.fmt === "LUI" ? "The immediate is written back directly. The drawing has no path for it."
    : d.fmt === "AUIPC" ? "PC + immediate is written back. The drawing has no adder for it."
    : null;
  const last: Datapath = {
    pc: r.pc, word: r.word, text: r.text, name: d.name, rd: d.rd, rs1: d.rs1, rs2: d.rs2, imm: d.imm, ctrl, usesRs1, usesRs2,
    a, rb, b, aluResult: aluOp === "none" ? 0 : alu(aluOp, a, b) ?? 0, memAddr: r.access?.addr ?? null, memData: r.access?.value ?? null,
    wbValue: ctrl.regWrite ? written : null, wrote: ctrl.regWrite && !!r.reg, taken: r.nextPc !== r.pc + 4, nextPc: r.nextPc, faults: [],
  };
  return { state: { cycle: r.n + 1, pc: r.pc, regs: before, mem: [], imem: [], listing: [], fault: "none", error: null, last }, direct: jump || d.fmt === "LUI" || d.fmt === "AUIPC", note };
}
