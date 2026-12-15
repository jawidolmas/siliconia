import type { Program } from "./asm";
import type { DebugEvent, Provenance } from "./events";
import { decode, disasm, regName } from "./isa";
import { CODE_BASE, CODE_LIMIT, DATA_BASE, DATA_LIMIT, MEM_SIZE, RODATA_BASE, RODATA_LIMIT, STACK_TOP, regionOf, type Region } from "./memmap";

export type FaultKind =
  | "null-deref" | "unmapped" | "stack-overflow" | "write-code" | "write-readonly" | "misaligned"
  | "exec" | "illegal" | "divide-by-zero" | "bad-ecall" | "step-limit";
export interface Fault { kind: FaultKind; message: string; addr?: number }

export interface RegChange { reg: number; before: number; after: number }
/** `before` and `after` are unsigned values of `size` bytes. */
export interface MemChange { addr: number; size: 1 | 2 | 4; before: number; after: number }
/** The one data access an instruction makes. This is what the cache view will be fed with. */
export interface Access { kind: "R" | "W"; addr: number; size: 1 | 2 | 4; value: number }

/**
 * Everything one instruction did, forward and backward. `reg` and `mem` hold both the old and the new value,
 * so a record can be applied or reverted without re-running anything. Records are plain JSON.
 */
export interface StepRecord {
  /** 0-based index of this step. */
  n: number;
  pc: number;
  nextPc: number;
  word: number;
  text: string;
  line: number | null;
  reg: RegChange | null;
  mem: MemChange | null;
  access: Access | null;
  /** Program output appended by this step. */
  out: string;
  end: "exit" | "fault" | null;
  exitCode: number | null;
  fault: Fault | null;
  events: DebugEvent[];
}

export interface MachineOptions {
  /** Trace cap: the run stops with a "step-limit" fault after this many instructions. */
  maxSteps?: number;
}
export const DEFAULT_MAX_STEPS = 200_000;

export const SYS_PRINT_INT = 1;
export const SYS_PUTCHAR = 2;
export const SYS_PRINT_STR = 3;
export const SYS_EXIT = 93;

const hex = (n: number) => "0x" + (n >>> 0).toString(16).padStart(8, "0");

/** The ALU. Returns null for a division by zero, which the machine turns into a fault. */
export function alu(name: string, a: number, b: number): number | null {
  switch (name) {
    case "add": case "addi": return (a + b) | 0;
    case "sub": return (a - b) | 0;
    case "sll": case "slli": return a << (b & 31);
    case "slt": case "slti": return a < b ? 1 : 0;
    case "sltu": case "sltiu": return a >>> 0 < b >>> 0 ? 1 : 0;
    case "xor": case "xori": return a ^ b;
    case "srl": case "srli": return (a >>> (b & 31)) | 0;
    case "sra": case "srai": return a >> (b & 31);
    case "or": case "ori": return a | b;
    case "and": case "andi": return a & b;
    case "mul": return Math.imul(a, b);
    case "div": return b === 0 ? null : a === -2147483648 && b === -1 ? a : Math.trunc(a / b) | 0;
    case "divu": return b === 0 ? null : Math.floor((a >>> 0) / (b >>> 0)) | 0;
    case "rem": return b === 0 ? null : a === -2147483648 && b === -1 ? 0 : (a % b) | 0;
    case "remu": return b === 0 ? null : ((a >>> 0) % (b >>> 0)) | 0;
  }
  throw new Error(`No ALU operation "${name}"`);
}

const branchTaken = (name: string, a: number, b: number) =>
  name === "beq" ? a === b : name === "bne" ? a !== b : name === "blt" ? a < b : name === "bge" ? a >= b : name === "bltu" ? a >>> 0 < b >>> 0 : a >>> 0 >= b >>> 0;

/**
 * A functional RV32IM machine with the memory map in memmap.ts. Not pipelined: one instruction per step.
 * `step()` executes and returns a StepRecord; `apply()` and `revert()` replay or undo a record exactly.
 * The machine is mutable for speed; all history lives in the records, which are immutable data.
 */
export class Machine {
  readonly regs = new Int32Array(32);
  readonly mem = new Uint8Array(MEM_SIZE);
  private readonly view = new DataView(this.mem.buffer);
  pc = CODE_BASE;
  /** Instructions executed so far. */
  steps = 0;
  out = "";
  halted = false;
  exitCode: number | null = null;
  fault: Fault | null = null;
  readonly codeEnd: number;
  readonly rodataEnd: number;
  readonly maxSteps: number;

  constructor(readonly program: Program, opts: MachineOptions = {}) {
    this.maxSteps = opts.maxSteps ?? DEFAULT_MAX_STEPS;
    this.codeEnd = CODE_BASE + program.words.length * 4;
    if (this.codeEnd > CODE_LIMIT) throw new Error(`Program is too large: ${program.words.length} instructions, the code region holds ${(CODE_LIMIT - CODE_BASE) / 4}`);
    program.words.forEach((w, i) => this.view.setUint32(CODE_BASE + i * 4, w, true));
    const rodata = program.rodata ?? [], data = program.data ?? [];
    if (rodata.length > RODATA_LIMIT - RODATA_BASE) throw new Error(`Too many string literals: ${rodata.length} bytes, the read-only region holds ${RODATA_LIMIT - RODATA_BASE}`);
    if (data.length > DATA_LIMIT - DATA_BASE) throw new Error(`Too much static data: ${data.length} bytes, the data region holds ${DATA_LIMIT - DATA_BASE}`);
    this.rodataEnd = RODATA_BASE + ((rodata.length + 3) & ~3);
    rodata.forEach((b, i) => { this.mem[RODATA_BASE + i] = b; });
    data.forEach((b, i) => { this.mem[DATA_BASE + i] = b; });
    this.regs[2] = STACK_TOP;
    this.regs[3] = DATA_BASE;
  }

  /** The region an address is in. Subclasses may override it, for example a test that maps extra memory. */
  protected regionAt(addr: number): Region {
    return regionOf(addr, this.codeEnd, this.rodataEnd);
  }

  private checkAccess(addr: number, size: number, write: boolean): Fault | null {
    const verb = write ? "store" : "load";
    if (addr % size !== 0) return { kind: "misaligned", message: `Misaligned ${size}-byte ${verb} at ${hex(addr)}: the address must be a multiple of ${size}`, addr };
    switch (this.regionAt(addr)) {
      case "null": return { kind: "null-deref", message: `Null pointer dereference: ${hex(addr)} is in the first 4 KiB, which is never mapped`, addr };
      case "unmapped": return { kind: "unmapped", message: `Segmentation fault: ${hex(addr)} is not mapped`, addr };
      case "guard": return { kind: "stack-overflow", message: `Stack overflow: ${hex(addr)} is in the guard gap below the stack`, addr };
      case "code": return write ? { kind: "write-code", message: `Write to the code region at ${hex(addr)}: code is read-only`, addr } : null;
      case "rodata": return write ? { kind: "write-readonly", message: `Write to read-only memory at ${hex(addr)}: string literals cannot be changed. Copy it into a char array first.`, addr } : null;
      default: return null;
    }
  }

  private peek(addr: number, size: 1 | 2 | 4): number {
    return size === 1 ? this.view.getUint8(addr) : size === 2 ? this.view.getUint16(addr, true) : this.view.getUint32(addr, true);
  }
  private poke(addr: number, size: 1 | 2 | 4, v: number): void {
    if (size === 1) this.view.setUint8(addr, v);
    else if (size === 2) this.view.setUint16(addr, v, true);
    else this.view.setUint32(addr, v, true);
  }

  /** Execute one instruction. Returns null if the machine has already stopped. */
  step(): StepRecord | null {
    if (this.halted) return null;
    const n = this.steps, cycle = n + 1, pc = this.pc;
    const inCode = pc % 4 === 0 && pc >= CODE_BASE && pc < this.codeEnd;
    const line = inCode ? (this.program.srcLines[(pc - CODE_BASE) >> 2] ?? null) : null;
    const rec: StepRecord = { n, pc, nextPc: pc, word: 0, text: "", line, reg: null, mem: null, access: null, out: "", end: null, exitCode: null, fault: null, events: [] };
    const ev = (component: string, kind: string, detail: string, extra: { before?: unknown; after?: unknown } = {}, provenance: Provenance = "core") => {
      rec.events.push({ cycle, component, kind, detail, ...extra, provenance, pc, line });
    };
    const commit = (): StepRecord => {
      this.apply(rec);
      return rec;
    };
    const fail = (kind: FaultKind, message: string, addr?: number): StepRecord => {
      rec.fault = addr === undefined ? { kind, message } : { kind, message, addr };
      rec.end = "fault";
      rec.nextPc = pc;
      ev("cpu", "fault", message);
      return commit();
    };

    if (!inCode) return fail("exec", pc % 4 ? `PC ${hex(pc)} is not 4-byte aligned` : `Execution fault: PC ${hex(pc)} is outside the program's code`, pc);
    const word = this.view.getUint32(pc, true);
    rec.word = word;
    const d = decode(word);
    if (!d) return fail("illegal", `Illegal instruction ${hex(word)} at PC ${hex(pc)}`, pc);
    rec.text = disasm(d);
    rec.nextPc = pc + 4;

    const regs = this.regs;
    const a = regs[d.rs1], b = regs[d.rs2];
    const setReg = (rd: number, v: number) => {
      if (rd === 0) return;
      rec.reg = { reg: rd, before: regs[rd], after: v | 0 };
      ev("register file", "write", `Write ${v | 0} to ${regName(rd)}`, { before: regs[rd], after: v | 0 });
    };

    switch (d.fmt) {
      case "R": {
        const v = alu(d.name, a, b);
        if (v === null) return fail("divide-by-zero", `Division by zero: ${regName(d.rs2)} is 0 in "${rec.text}"`);
        setReg(d.rd, v);
        break;
      }
      case "I": case "SHIFT": setReg(d.rd, alu(d.name, a, d.imm)!); break;
      case "LOAD": {
        const size = d.name === "lw" ? 4 : d.name === "lh" || d.name === "lhu" ? 2 : 1;
        const addr = (a + d.imm) >>> 0;
        const f = this.checkAccess(addr, size, false);
        if (f) return fail(f.kind, f.message, addr);
        const v = d.name === "lb" ? this.view.getInt8(addr) : d.name === "lbu" ? this.view.getUint8(addr)
          : d.name === "lh" ? this.view.getInt16(addr, true) : d.name === "lhu" ? this.view.getUint16(addr, true) : this.view.getInt32(addr, true);
        rec.access = { kind: "R", addr, size, value: v };
        ev("memory", "read", `Read ${size} byte${size > 1 ? "s" : ""} at ${hex(addr)} (${this.regionAt(addr)}): ${v}`, { after: v });
        setReg(d.rd, v);
        break;
      }
      case "STORE": {
        const size = d.name === "sw" ? 4 : d.name === "sh" ? 2 : 1;
        const addr = (a + d.imm) >>> 0;
        const f = this.checkAccess(addr, size, true);
        if (f) return fail(f.kind, f.message, addr);
        const after = size === 4 ? b >>> 0 : b & (size === 2 ? 0xffff : 0xff);
        const before = this.peek(addr, size);
        rec.mem = { addr, size, before, after };
        rec.access = { kind: "W", addr, size, value: after };
        ev("memory", "write", `Write ${size} byte${size > 1 ? "s" : ""} at ${hex(addr)} (${this.regionAt(addr)}): ${before} becomes ${after}`, { before, after });
        break;
      }
      case "B": {
        const taken = branchTaken(d.name, a, b);
        const target = (pc + d.imm) >>> 0;
        if (taken) rec.nextPc = target;
        ev("pc", "branch", `Branch ${taken ? `taken to ${hex(target)}` : "not taken"}`);
        break;
      }
      case "JAL": {
        const target = (pc + d.imm) >>> 0;
        setReg(d.rd, pc + 4);
        rec.nextPc = target;
        ev("pc", d.rd === 1 ? "call" : "jump", `${d.rd === 1 ? "Call" : "Jump to"} ${hex(target)}`);
        break;
      }
      case "JALR": {
        const target = ((a + d.imm) & ~1) >>> 0;
        setReg(d.rd, pc + 4);
        rec.nextPc = target;
        const isRet = d.rd === 0 && d.rs1 === 1 && d.imm === 0;
        ev("pc", isRet ? "return" : d.rd === 1 ? "call" : "jump", `${isRet ? "Return to" : "Jump to"} ${hex(target)}`);
        break;
      }
      case "LUI": setReg(d.rd, d.imm); break;
      case "AUIPC": setReg(d.rd, pc + d.imm); break;
      case "ECALL": {
        const num = regs[17], arg = regs[10];
        if (num === SYS_EXIT) {
          rec.end = "exit";
          rec.exitCode = arg;
          ev("runtime", "exit", `Program exited with code ${arg}`, {}, "runtime");
        } else if (num === SYS_PRINT_INT) {
          rec.out = String(arg);
          ev("runtime", "output", `Printed ${arg}`, {}, "runtime");
        } else if (num === SYS_PRINT_STR) {
          let text = "";
          for (let p = arg >>> 0; ; p++) {
            const f = this.checkAccess(p, 1, false);
            if (f) return fail(f.kind, `print_str: ${f.message}`, p);
            const c = this.mem[p];
            if (c === 0) break;
            text += String.fromCharCode(c);
          }
          rec.out = text;
          ev("runtime", "output", `Printed string "${text.length > 40 ? text.slice(0, 40) + "..." : text}"`, {}, "runtime");
        } else if (num === SYS_PUTCHAR) {
          rec.out = String.fromCharCode(arg & 0xff);
          ev("runtime", "output", `Printed character ${arg & 0xff}`, {}, "runtime");
        } else return fail("bad-ecall", `Unknown environment call ${num}`);
        break;
      }
    }

    if (!rec.end && n + 1 >= this.maxSteps) {
      rec.end = "fault";
      rec.fault = { kind: "step-limit", message: `Trace cap reached after ${this.maxSteps} instructions. The program may loop forever, or it may need a larger cap.` };
      ev("cpu", "halt", rec.fault.message);
    }
    return commit();
  }

  /** Redo a record. The record must be the next one in order. */
  apply(rec: StepRecord): void {
    if (this.steps !== rec.n) throw new Error(`Cannot apply step ${rec.n}: the machine is at step ${this.steps}`);
    if (rec.reg) this.regs[rec.reg.reg] = rec.reg.after;
    if (rec.mem) this.poke(rec.mem.addr, rec.mem.size, rec.mem.after);
    this.pc = rec.nextPc;
    this.out += rec.out;
    this.steps = rec.n + 1;
    if (rec.end) {
      this.halted = true;
      this.exitCode = rec.exitCode;
      this.fault = rec.fault;
    }
  }

  /** Undo the most recently applied record. */
  revert(rec: StepRecord): void {
    if (this.steps !== rec.n + 1) throw new Error(`Cannot revert step ${rec.n}: the machine is at step ${this.steps}`);
    if (rec.reg) this.regs[rec.reg.reg] = rec.reg.before;
    if (rec.mem) this.poke(rec.mem.addr, rec.mem.size, rec.mem.before);
    this.pc = rec.pc;
    this.out = this.out.slice(0, this.out.length - rec.out.length);
    this.steps = rec.n;
    if (rec.end) {
      this.halted = false;
      this.exitCode = null;
      this.fault = null;
    }
  }

  /** One string that changes whenever any part of the machine state changes. Used by the step-back tests. */
  fingerprint(): string {
    let h = 0x811c9dc5;
    for (let i = 0; i < this.mem.length; i++) h = Math.imul(h ^ this.mem[i], 0x01000193);
    return [this.pc, this.steps, this.halted ? 1 : 0, this.exitCode, this.out, this.regs.join(","), (h >>> 0).toString(16)].join("|");
  }
}
