import type { Program } from "./asm";
import type { DebugEvent, Provenance } from "./events";
import { decode, disasm, regName } from "./isa";
import { arraySpans, addressOf, boundsMessage, describeAddress, guardHit, type Frame, type Place, type VarInfo } from "./vars";
import { CODE_BASE, CODE_LIMIT, DATA_BASE, DATA_LIMIT, HEAP_BASE, HEAP_LIMIT, HEAP_REDZONE, MEM_SIZE, RODATA_BASE, RODATA_LIMIT, STACK_TOP, regionOf, type Region } from "./memmap";

export type FaultKind =
  | "null-deref" | "unmapped" | "stack-overflow" | "write-code" | "write-readonly" | "misaligned"
  | "exec" | "illegal" | "divide-by-zero" | "bad-ecall" | "step-limit"
  | "use-after-free" | "heap-overflow" | "heap-underflow" | "heap-wild" | "double-free" | "invalid-free" | "mismatched-free" | "out-of-memory"
  | "array-overflow" | "array-underflow";
export interface Fault { kind: FaultKind; message: string; addr?: number }

export interface RegChange { reg: number; before: number; after: number }
/** `before` and `after` are unsigned values of `size` bytes. */
export interface MemChange { addr: number; size: 1 | 2 | 4; before: number; after: number }
/** The one data access an instruction makes. This is what the cache view will be fed with. */
export interface Access { kind: "R" | "W"; addr: number; size: 1 | 2 | 4; value: number }

/** One heap allocation, live or freed. The table of these is the simulated allocator's exact state. */
export interface Block {
  /** Address of the first usable byte. */
  addr: number;
  /** Bytes the program asked for. Only these are usable. */
  size: number;
  /** Bytes reserved for the block: `size` rounded up to a multiple of 8. */
  cap: number;
  state: "live" | "freed";
  allocStep: number;
  allocPc: number;
  allocLine: number | null;
  freeStep: number | null;
  freePc: number | null;
  freeLine: number | null;
  /** Set for a block made by C++ `new` or `new[]`. Absent for malloc, calloc and realloc. */
  by?: "new" | "new[]";
}
/** A change to the allocation table. `before` is null when the block is new. */
export interface HeapDelta { index: number; before: Block | null; after: Block; brkBefore: number; brkAfter: number }
/** A run of bytes changed by a runtime call such as calloc, trimmed to the bytes that actually differ. */
export interface BulkChange { addr: number; before: number[]; after: number[] }

/** A frame created or given back by one instruction. */
export interface FrameDelta { kind: "push" | "pop"; frame: Frame }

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
  /** Set when the step changed the allocation table (malloc, calloc or free). */
  heap: HeapDelta | null;
  /** Set when realloc gave back the old block, after `heap` added the new one. */
  released: HeapDelta | null;
  /** Set when the step changed a run of memory (calloc on reused memory, or the bytes realloc copied). */
  bulk: BulkChange | null;
  /** Set when the step created or gave back a stack frame. */
  frame: FrameDelta | null;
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
export const SYS_MALLOC = 4;
export const SYS_FREE = 5;
export const SYS_CALLOC = 6;
export const SYS_PRINT_UINT = 7;
export const SYS_REALLOC = 8;
export const SYS_NEW = 10;
export const SYS_DELETE = 11;
/** The size of the live block that starts at a0, or 0. `delete` asks before it runs destructors. */
export const SYS_LIVE_SIZE = 12;
export const SYS_EXIT = 93;

const hex = (n: number) => "0x" + (n >>> 0).toString(16).padStart(8, "0");

/** Each way of making a heap block has one way of giving it back. */
const releaseWith = (by: Block["by"]) => (by === "new" ? "delete" : by === "new[]" ? "delete[]" : "free");
const mismatch = (b: Block, used: string) =>
  `Mismatched release: the block at ${hex(b.addr)} came from ${b.by ?? "malloc"}${b.allocLine === null ? "" : ` at line ${b.allocLine}`}, so release it with ${releaseWith(b.by)}, not ${used}`;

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
  /** The allocation table, in address order. Replaced entry by entry, never edited in place, so records can share it. */
  private blocks: Block[] = [];
  /** Where the next fresh block would start (before its guard space). */
  private brk = HEAP_BASE;
  /** Live stack frames, outermost first. */
  private stack: Frame[] = [];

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

  private checkAccess(addr: number, size: number, write: boolean, bound: VarInfo | null = null): Fault | null {
    const verb = write ? "store" : "load";
    // Indexing a declared array is checked against that array, however far the index strays.
    if (bound) {
      const top = bound.kind === "global" ? undefined : this.stack[this.stack.length - 1];
      const out = boundsMessage(bound, top?.func, addressOf(bound, top?.fp ?? 0), addr, size, write);
      if (out) return { ...out, addr };
    }
    if (addr % size !== 0) return { kind: "misaligned", message: `Misaligned ${size}-byte ${verb} at ${hex(addr)}: the address must be a multiple of ${size}`, addr };
    switch (this.regionAt(addr)) {
      case "null": return { kind: "null-deref", message: `Null pointer dereference: ${hex(addr)} is in the first 4 KiB, which is never mapped`, addr };
      case "unmapped": return { kind: "unmapped", message: `Segmentation fault: ${hex(addr)} is not mapped`, addr };
      case "guard": return { kind: "stack-overflow", message: `Stack overflow: ${hex(addr)} is in the guard gap below the stack`, addr };
      case "code": return write ? { kind: "write-code", message: `Write to the code region at ${hex(addr)}: code is read-only`, addr } : null;
      case "heap": return this.heapFault(addr, size, write);
      case "rodata": return write ? { kind: "write-readonly", message: `Write to read-only memory at ${hex(addr)}: string literals cannot be changed. Copy it into a char array first.`, addr } : null;
      case "data": case "stack": return this.guardFault(addr, size, write);
      default: return null;
    }
  }

  /** An access through a pointer that strays into the guard space beside an array. */
  private guardFault(addr: number, size: number, write: boolean): Fault | null {
    const info = this.program.debug;
    if (!info) return null;
    const s = guardHit(arraySpans(info, this.stack), addr, size);
    if (!s) return null;
    const out = boundsMessage(s.v, s.func, s.start, addr, size, write);
    return out ? { ...out, addr } : null;
  }

  // ---- frames and variables
  /** Live stack frames, outermost first. Empty before main starts and for programs without debug information. */
  frames(): readonly Frame[] { return this.stack; }
  /** What an address is in the program's own terms: a variable, an array element or a saved register. */
  describe(addr: number): Place | null {
    return this.program.debug ? describeAddress(this.program.debug, this.stack, addr) : null;
  }
  /** The parameters and locals in scope in frame `i`, with where each one is. */
  variables(i: number): { info: VarInfo; addr: number }[] {
    const f = this.stack[i];
    const fn = this.program.debug?.funcs.find((x) => x.name === f?.func);
    if (!f || !fn) return [];
    // An outer frame is stopped at its call, not at the current instruction.
    const at = i === this.stack.length - 1 ? this.pc : this.stack[i + 1].callPc;
    return fn.vars.filter((v) => at >= v.from && at < v.to).map((v) => ({ info: v, addr: f.fp + v.at }));
  }

  // ---- the simulated heap
  /** The allocation table. Blocks are never removed: freed ones stay, so a dangling access can be named exactly. */
  allocations(): readonly Block[] { return this.blocks; }
  /** Blocks still allocated. At exit these are the leaks. */
  leaks(): Block[] { return this.blocks.filter((b) => b.state === "live"); }
  /** End of the heap in use: addresses at or above it were never handed out. */
  heapEnd(): number { return this.brk; }

  /** Index of the block whose reserved span (guard space, bytes and rounding pad) contains `addr`, or -1. */
  private findBlock(addr: number): number {
    let lo = 0, hi = this.blocks.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1, b = this.blocks[mid];
      if (addr < b.addr - HEAP_REDZONE) hi = mid - 1;
      else if (addr >= b.addr + b.cap) lo = mid + 1;
      else return mid;
    }
    return -1;
  }

  /** The block a release call means. A block of 0 bytes covers no address, so it is matched by its start. */
  private blockFor(p: number): number {
    const i = this.findBlock(p);
    return i >= 0 ? i : this.blocks.findIndex((b) => b.cap === 0 && b.addr === p);
  }

  private heapFault(addr: number, size: number, write: boolean): Fault | null {
    const verb = write ? "store" : "load";
    const bytes = (n: number) => `${n} byte${n === 1 ? "" : "s"}`;
    let i = this.findBlock(addr);
    // Every block has the next one's guard space after it, except the last. Give that one the same room, so that
    // running off its end is reported as an overflow, whatever its size.
    const last = this.blocks[this.blocks.length - 1];
    if (i < 0 && last && last.cap > 0 && addr >= last.addr + last.cap && addr < last.addr + last.cap + HEAP_REDZONE) i = this.blocks.length - 1;
    if (i < 0) return { kind: "heap-wild", message: `Heap ${verb} at ${hex(addr)} touches memory that was never allocated (the heap in use ends at ${hex(this.brk)})`, addr };
    let b = this.blocks[i];
    // An address in a block's guard space is usually an overflow of the block before it: blame the nearer edge.
    if (addr < b.addr && i > 0) {
      const prev = this.blocks[i - 1];
      if (addr - (prev.addr + prev.size) <= b.addr - addr) b = prev;
    }
    const end = b.addr + b.size;
    const where = `the ${b.size}-byte block at ${hex(b.addr)}`;
    const allocated = b.allocLine === null ? "" : ` (allocated at line ${b.allocLine})`;
    if (b.state === "freed") {
      if (addr < end && addr + size > b.addr) {
        const freed = b.freeLine === null ? "" : ` at line ${b.freeLine}`;
        return { kind: "use-after-free", message: `Use after free: ${verb} of ${bytes(size)} at ${hex(addr)} is inside ${where}, which was freed${freed}${allocated}`, addr };
      }
      return { kind: "heap-overflow", message: `Heap buffer overflow: ${verb} of ${bytes(size)} at ${hex(addr)} is next to ${where}, which was already freed${allocated}`, addr };
    }
    if (addr >= b.addr && addr + size <= end) return null;
    if (addr < b.addr) return { kind: "heap-underflow", message: `Heap buffer underflow: ${verb} of ${bytes(size)} at ${hex(addr)} is ${bytes(b.addr - addr)} before the start of ${where}${allocated}`, addr };
    return { kind: "heap-overflow", message: `Heap buffer overflow: ${verb} of ${bytes(size)} at ${hex(addr)} is ${bytes(addr + size - end)} past the end of ${where}${allocated}`, addr };
  }

  /**
   * Decide what malloc(size) does, without changing anything. Fresh memory comes from the top of the heap. Freed
   * blocks are not reused until the heap runs out, so a dangling pointer keeps being caught. Then the oldest freed
   * block that is big enough is reused. Returns null when there is no room.
   */
  private planAlloc(size: number, step: number, pc: number, line: number | null): { delta: HeapDelta; addr: number; reused: boolean } | null {
    const cap = Math.ceil(size / 8) * 8;
    if (cap > HEAP_LIMIT - HEAP_BASE) return null;
    const mk = (addr: number, c: number): Block => ({ addr, size, cap: c, state: "live", allocStep: step, allocPc: pc, allocLine: line, freeStep: null, freePc: null, freeLine: null });
    const addr = this.brk + HEAP_REDZONE;
    if (addr + cap <= HEAP_LIMIT) {
      return { delta: { index: this.blocks.length, before: null, after: mk(addr, cap), brkBefore: this.brk, brkAfter: addr + cap }, addr, reused: false };
    }
    let best = -1;
    this.blocks.forEach((b, i) => {
      if (b.state === "freed" && b.cap >= cap && (best < 0 || b.freeStep! < this.blocks[best].freeStep!)) best = i;
    });
    if (best < 0) return null;
    const old = this.blocks[best];
    return { delta: { index: best, before: old, after: mk(old.addr, old.cap), brkBefore: this.brk, brkAfter: this.brk }, addr: old.addr, reused: true };
  }

  /** The bytes that change when a block that is being reused is filled with zeros, trimmed to those that differ. */
  private zeroed(addr: number, size: number): BulkChange | null {
    const old = Array.from(this.mem.subarray(addr, addr + size));
    const lo = old.findIndex((v) => v !== 0);
    if (lo < 0) return null;
    let hi = old.length - 1;
    while (old[hi] === 0) hi--;
    const before = old.slice(lo, hi + 1);
    return { addr: addr + lo, before, after: new Array(before.length).fill(0) };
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
    const rec: StepRecord = { n, pc, nextPc: pc, word: 0, text: "", line, reg: null, mem: null, heap: null, released: null, bulk: null, frame: null, access: null, out: "", end: null, exitCode: null, fault: null, events: [] };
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
        const f = this.checkAccess(addr, size, false, this.program.bounds?.[(pc - CODE_BASE) >> 2]);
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
        const f = this.checkAccess(addr, size, true, this.program.bounds?.[(pc - CODE_BASE) >> 2]);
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
          const live = this.leaks();
          if (live.length) {
            for (const b of live.slice(0, 10)) ev("heap", "leak", `Leaked ${b.size} byte${b.size === 1 ? "" : "s"} at ${hex(b.addr)}${b.allocLine === null ? "" : ` (allocated at line ${b.allocLine})`}`, {}, "runtime");
            const total = live.reduce((t, b) => t + b.size, 0);
            ev("heap", "leak-summary", `${live.length} block${live.length === 1 ? "" : "s"} (${total} bytes) still allocated at exit`, {}, "runtime");
          }
        } else if (num === SYS_PRINT_INT) {
          rec.out = String(arg);
          ev("runtime", "output", `Printed ${arg}`, {}, "runtime");
        } else if (num === SYS_PRINT_UINT) {
          rec.out = String(arg >>> 0);
          ev("runtime", "output", `Printed ${arg >>> 0}`, {}, "runtime");
        } else if (num === SYS_REALLOC) {
          const p = arg >>> 0, size = regs[11] >>> 0;
          const name = `realloc(${hex(p)}, ${size})`;
          let i = -1;
          if (p !== 0) {
            i = this.blockFor(p);
            const b = i >= 0 ? this.blocks[i] : undefined;
            if (!b || b.addr !== p) return fail("invalid-free", `Invalid realloc: ${hex(p)} was not returned by malloc`, p);
            if (b.by) return fail("mismatched-free", mismatch(b, "realloc"), p);
            if (b.state === "freed") return fail("double-free", `Invalid realloc: the block at ${hex(p)} was already freed${b.freeLine === null ? "" : ` at line ${b.freeLine}`}`, p);
          }
          const old = i >= 0 ? this.blocks[i] : null;
          const release = (brk: number): HeapDelta => ({ index: i, before: old, after: { ...old!, state: "freed", freeStep: n, freePc: pc, freeLine: line }, brkBefore: brk, brkAfter: brk });
          if (old && size === 0) {
            rec.heap = release(this.brk);
            setReg(10, 0);
            ev("heap", "realloc", `${name}: ${old.size} bytes released, returned NULL`, {}, "runtime");
          } else {
            // Always a new block, so a pointer kept from before the call is caught when it is used.
            const plan = this.planAlloc(size, n, pc, line);
            if (!plan) {
              setReg(10, 0);
              ev("heap", "malloc-fail", `${name} failed: not enough heap, returned NULL. The old block is unchanged.`, {}, "runtime");
            } else {
              rec.heap = plan.delta;
              const keep = old ? Math.min(old.size, size) : 0;
              if (old) {
                rec.released = release(plan.delta.brkAfter);
                if (keep) rec.bulk = { addr: plan.addr, before: Array.from(this.mem.subarray(plan.addr, plan.addr + keep)), after: Array.from(this.mem.subarray(p, p + keep)) };
              }
              setReg(10, plan.addr);
              ev("heap", "realloc", `${name} returned ${hex(plan.addr)}${old ? `, copied ${keep} byte${keep === 1 ? "" : "s"} and freed the old block` : ""}`, { before: p, after: plan.addr }, "runtime");
            }
          }
        } else if (num === SYS_MALLOC || num === SYS_CALLOC) {
          const calloc = num === SYS_CALLOC;
          const x = arg >>> 0, y = regs[11] >>> 0;
          const size = calloc ? x * y : x;
          const name = calloc ? `calloc(${x}, ${y})` : `malloc(${x})`;
          const plan = size > 0xffffffff ? null : this.planAlloc(size, n, pc, line);
          if (!plan) {
            setReg(10, 0);
            ev("heap", "malloc-fail", `${name} failed: not enough heap, returned NULL`, {}, "runtime");
          } else {
            rec.heap = plan.delta;
            if (calloc) rec.bulk = this.zeroed(plan.addr, size);
            setReg(10, plan.addr);
            ev("heap", "malloc", `${name} returned ${hex(plan.addr)}${plan.reused ? " (reusing a freed block)" : ""}`, { after: plan.addr }, "runtime");
          }
        } else if (num === SYS_FREE) {
          const p = arg >>> 0;
          if (p === 0) ev("heap", "free", "free(NULL): nothing to do", {}, "runtime");
          else {
            const i = this.blockFor(p);
            const b = i >= 0 ? this.blocks[i] : undefined;
            if (!b || b.addr !== p) {
              const why = b && p > b.addr && p < b.addr + b.size
                ? `${hex(p)} is inside the ${b.size}-byte block at ${hex(b.addr)}; free needs the address malloc returned`
                : `${hex(p)} was not returned by malloc`;
              return fail("invalid-free", `Invalid free: ${why}`, p);
            }
            if (b.state === "freed") {
              return fail("double-free", `Double free: the block at ${hex(p)} was already freed${b.freeLine === null ? "" : ` at line ${b.freeLine}`}`, p);
            }
            if (b.by) return fail("mismatched-free", mismatch(b, "free"), p);
            rec.heap = { index: i, before: b, after: { ...b, state: "freed", freeStep: n, freePc: pc, freeLine: line }, brkBefore: this.brk, brkAfter: this.brk };
            ev("heap", "free", `free(${hex(p)}): ${b.size} byte${b.size === 1 ? "" : "s"} released`, {}, "runtime");
          }
        } else if (num === SYS_NEW) {
          const count = arg >>> 0, each = regs[11] >>> 0, array = regs[13] !== 0;
          const name = array ? `new[] (${count} element${count === 1 ? "" : "s"} of ${each} bytes)` : `new (${each} bytes)`;
          const size = count * each;
          const plan = size > 0xffffffff ? null : this.planAlloc(size, n, pc, line);
          // Real C++ would throw std::bad_alloc. There are no exceptions here, so the run stops.
          if (!plan) return fail("out-of-memory", `${name} failed: not enough heap. There are no exceptions here, so the program stops.`);
          plan.delta.after.by = array ? "new[]" : "new";
          rec.heap = plan.delta;
          if (regs[12] !== 0) rec.bulk = this.zeroed(plan.addr, size);
          setReg(10, plan.addr);
          ev("heap", "malloc", `${name} returned ${hex(plan.addr)}${plan.reused ? " (reusing a freed block)" : ""}`, { after: plan.addr }, "runtime");
        } else if (num === SYS_DELETE) {
          const p = arg >>> 0, used = regs[11] !== 0 ? "delete[]" : "delete";
          if (p === 0) ev("heap", "free", `${used} of a null pointer: nothing to do`, {}, "runtime");
          else {
            const i = this.blockFor(p);
            const b = i >= 0 ? this.blocks[i] : undefined;
            if (!b || b.addr !== p) return fail("invalid-free", `Invalid ${used}: ${hex(p)} is not an address that new returned`, p);
            if (b.state === "freed") return fail("double-free", `Double free: the block at ${hex(p)} was already freed${b.freeLine === null ? "" : ` at line ${b.freeLine}`}`, p);
            if (releaseWith(b.by) !== used) return fail("mismatched-free", mismatch(b, used), p);
            rec.heap = { index: i, before: b, after: { ...b, state: "freed", freeStep: n, freePc: pc, freeLine: line }, brkBefore: this.brk, brkAfter: this.brk };
            ev("heap", "free", `${used} ${hex(p)}: ${b.size} byte${b.size === 1 ? "" : "s"} released`, {}, "runtime");
          }
        } else if (num === SYS_LIVE_SIZE) {
          const p = arg >>> 0;
          setReg(10, this.blocks.find((b) => b.state === "live" && b.addr === p)?.size ?? 0);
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

    for (const fn of this.program.debug?.funcs ?? []) {
      if (pc === fn.frameAt) rec.frame = { kind: "push", frame: { func: fn.name, fp: rec.reg!.after >>> 0, callPc: (regs[1] - 4) >>> 0 } };
      else if (pc === fn.leaveAt) rec.frame = { kind: "pop", frame: this.stack[this.stack.length - 1] };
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
    if (rec.bulk) this.mem.set(rec.bulk.after, rec.bulk.addr);
    if (rec.heap) {
      const h = rec.heap;
      if (h.index === this.blocks.length) this.blocks.push({ ...h.after });
      else this.blocks[h.index] = { ...h.after };
      this.brk = h.brkAfter;
    }
    if (rec.released) this.blocks[rec.released.index] = { ...rec.released.after };
    if (rec.frame) {
      if (rec.frame.kind === "push") this.stack.push(rec.frame.frame);
      else this.stack.pop();
    }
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
    if (rec.bulk) this.mem.set(rec.bulk.before, rec.bulk.addr);
    if (rec.released) this.blocks[rec.released.index] = { ...rec.released.before! };
    if (rec.heap) {
      const h = rec.heap;
      if (h.before === null) this.blocks.length = h.index;
      else this.blocks[h.index] = { ...h.before };
      this.brk = h.brkBefore;
    }
    if (rec.frame) {
      if (rec.frame.kind === "push") this.stack.pop();
      else this.stack.push(rec.frame.frame);
    }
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
    return [this.pc, this.steps, this.halted ? 1 : 0, this.exitCode, this.out, this.regs.join(","), (h >>> 0).toString(16), this.brk, JSON.stringify(this.blocks), JSON.stringify(this.stack)].join("|");
  }
}
