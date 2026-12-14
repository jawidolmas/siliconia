/**
 * RV32IM for the debugger: encode, decode and disassemble.
 * This is a superset of the CPU lab's RV32I subset (src/labs/cpu/isa.ts), which stays untouched.
 * It adds jalr (function return), byte and half loads and stores, unsigned branches, auipc, ecall and mul/div/rem.
 * A test checks that every shared instruction encodes to the same word as the CPU lab's assembler.
 */
export type Fmt = "R" | "I" | "SHIFT" | "LOAD" | "STORE" | "B" | "LUI" | "AUIPC" | "JAL" | "JALR" | "ECALL";

export interface Instr {
  word: number;
  fmt: Fmt;
  name: string;
  rd: number;
  rs1: number;
  rs2: number;
  /** Sign-extended immediate. For lui and auipc this is the full shifted value. For shifts it is the shift amount. */
  imm: number;
}

export const R_OPS: Record<string, [number, number]> = {
  add: [0, 0], sub: [0, 0x20], sll: [1, 0], slt: [2, 0], sltu: [3, 0], xor: [4, 0], srl: [5, 0], sra: [5, 0x20], or: [6, 0], and: [7, 0],
  mul: [0, 1], div: [4, 1], divu: [5, 1], rem: [6, 1], remu: [7, 1],
};
export const I_OPS: Record<string, number> = { addi: 0, slti: 2, sltiu: 3, xori: 4, ori: 6, andi: 7 };
export const SHIFT_OPS: Record<string, [number, number]> = { slli: [1, 0], srli: [5, 0], srai: [5, 0x20] };
export const LOAD_OPS: Record<string, number> = { lb: 0, lh: 1, lw: 2, lbu: 4, lhu: 5 };
export const STORE_OPS: Record<string, number> = { sb: 0, sh: 1, sw: 2 };
export const B_OPS: Record<string, number> = { beq: 0, bne: 1, blt: 4, bge: 5, bltu: 6, bgeu: 7 };
export const OPC = { LUI: 0x37, AUIPC: 0x17, JAL: 0x6f, JALR: 0x67, B: 0x63, LOAD: 0x03, STORE: 0x23, I: 0x13, R: 0x33, SYS: 0x73 } as const;

export const REG_NAMES = [
  "zero", "ra", "sp", "gp", "tp", "t0", "t1", "t2", "s0", "s1", "a0", "a1", "a2", "a3", "a4", "a5", "a6", "a7",
  "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10", "s11", "t3", "t4", "t5", "t6",
] as const;
export const regName = (i: number): string => REG_NAMES[i] ?? `x${i}`;

const has = (o: object, k: string) => Object.hasOwn(o, k);
const u = (n: number) => n >>> 0;

export interface Fields { rd?: number; rs1?: number; rs2?: number; imm?: number }

/** Build the 32-bit machine word for one instruction. Range checks are the assembler's job. */
export function encode(name: string, { rd = 0, rs1 = 0, rs2 = 0, imm = 0 }: Fields = {}): number {
  if (has(R_OPS, name)) {
    const [f3, f7] = R_OPS[name];
    return u((f7 << 25) | (rs2 << 20) | (rs1 << 15) | (f3 << 12) | (rd << 7) | OPC.R);
  }
  if (has(I_OPS, name)) return u(((imm & 0xfff) << 20) | (rs1 << 15) | (I_OPS[name] << 12) | (rd << 7) | OPC.I);
  if (has(SHIFT_OPS, name)) {
    const [f3, f7] = SHIFT_OPS[name];
    return u((f7 << 25) | ((imm & 31) << 20) | (rs1 << 15) | (f3 << 12) | (rd << 7) | OPC.I);
  }
  if (has(LOAD_OPS, name)) return u(((imm & 0xfff) << 20) | (rs1 << 15) | (LOAD_OPS[name] << 12) | (rd << 7) | OPC.LOAD);
  if (has(STORE_OPS, name)) {
    return u((((imm >> 5) & 0x7f) << 25) | (rs2 << 20) | (rs1 << 15) | (STORE_OPS[name] << 12) | ((imm & 0x1f) << 7) | OPC.STORE);
  }
  if (has(B_OPS, name)) {
    return u((((imm >> 12) & 1) << 31) | (((imm >> 5) & 0x3f) << 25) | (rs2 << 20) | (rs1 << 15) | (B_OPS[name] << 12) | (((imm >> 1) & 0xf) << 8) | (((imm >> 11) & 1) << 7) | OPC.B);
  }
  switch (name) {
    case "jal":
      return u((((imm >> 20) & 1) << 31) | (((imm >> 1) & 0x3ff) << 21) | (((imm >> 11) & 1) << 20) | (((imm >> 12) & 0xff) << 12) | (rd << 7) | OPC.JAL);
    case "jalr": return u(((imm & 0xfff) << 20) | (rs1 << 15) | (rd << 7) | OPC.JALR);
    case "lui": return u((imm & 0xfffff000) | (rd << 7) | OPC.LUI);
    case "auipc": return u((imm & 0xfffff000) | (rd << 7) | OPC.AUIPC);
    case "ecall": return OPC.SYS;
  }
  throw new Error(`Unknown instruction "${name}"`);
}

/** Decode one machine word, or return null if it is not a valid RV32IM instruction. */
export function decode(word: number): Instr | null {
  const w = word | 0;
  const opcode = w & 0x7f, rd = (w >> 7) & 31, f3 = (w >> 12) & 7, rs1 = (w >> 15) & 31, rs2 = (w >> 20) & 31, f7 = (w >>> 25) & 0x7f;
  const mk = (fmt: Fmt, name: string, f: Fields): Instr => ({ word: w >>> 0, fmt, name, rd: f.rd ?? 0, rs1: f.rs1 ?? 0, rs2: f.rs2 ?? 0, imm: f.imm ?? 0 });
  switch (opcode) {
    case OPC.R: {
      const e = Object.entries(R_OPS).find(([, [a, b]]) => a === f3 && b === f7);
      return e ? mk("R", e[0], { rd, rs1, rs2 }) : null;
    }
    case OPC.I: {
      if (f3 === 1 || f3 === 5) {
        const e = Object.entries(SHIFT_OPS).find(([, [a, b]]) => a === f3 && b === f7);
        return e ? mk("SHIFT", e[0], { rd, rs1, imm: rs2 }) : null;
      }
      const e = Object.entries(I_OPS).find(([, a]) => a === f3);
      return e ? mk("I", e[0], { rd, rs1, imm: w >> 20 }) : null;
    }
    case OPC.LOAD: {
      const e = Object.entries(LOAD_OPS).find(([, a]) => a === f3);
      return e ? mk("LOAD", e[0], { rd, rs1, imm: w >> 20 }) : null;
    }
    case OPC.STORE: {
      const e = Object.entries(STORE_OPS).find(([, a]) => a === f3);
      return e ? mk("STORE", e[0], { rs1, rs2, imm: ((w >> 25) << 5) | ((w >> 7) & 31) }) : null;
    }
    case OPC.B: {
      const e = Object.entries(B_OPS).find(([, a]) => a === f3);
      const imm = ((w >> 31) << 12) | (((w >> 7) & 1) << 11) | (((w >> 25) & 0x3f) << 5) | (((w >> 8) & 0xf) << 1);
      return e ? mk("B", e[0], { rs1, rs2, imm }) : null;
    }
    case OPC.JAL: {
      const imm = ((w >> 31) << 20) | (((w >> 12) & 0xff) << 12) | (((w >> 20) & 1) << 11) | (((w >> 21) & 0x3ff) << 1);
      return mk("JAL", "jal", { rd, imm });
    }
    case OPC.JALR: return f3 === 0 ? mk("JALR", "jalr", { rd, rs1, imm: w >> 20 }) : null;
    case OPC.LUI: return mk("LUI", "lui", { rd, imm: w & 0xfffff000 });
    case OPC.AUIPC: return mk("AUIPC", "auipc", { rd, imm: w & 0xfffff000 });
    case OPC.SYS: return w === OPC.SYS ? mk("ECALL", "ecall", {}) : null;
    default: return null;
  }
}

const sgn = (n: number) => (n >= 0 ? `+${n}` : String(n));

/** One-line assembly for a decoded instruction, with ABI register names. Faithful to the machine word: no pseudo-instructions. */
export function disasm(d: Instr): string {
  const r = regName;
  switch (d.fmt) {
    case "R": return `${d.name} ${r(d.rd)}, ${r(d.rs1)}, ${r(d.rs2)}`;
    case "I": case "SHIFT": return `${d.name} ${r(d.rd)}, ${r(d.rs1)}, ${d.imm}`;
    case "LOAD": return `${d.name} ${r(d.rd)}, ${d.imm}(${r(d.rs1)})`;
    case "STORE": return `${d.name} ${r(d.rs2)}, ${d.imm}(${r(d.rs1)})`;
    case "B": return `${d.name} ${r(d.rs1)}, ${r(d.rs2)}, ${sgn(d.imm)}`;
    case "LUI": case "AUIPC": return `${d.name} ${r(d.rd)}, 0x${(d.imm >>> 12).toString(16)}`;
    case "JAL": return `jal ${r(d.rd)}, ${sgn(d.imm)}`;
    case "JALR": return `jalr ${r(d.rd)}, ${d.imm}(${r(d.rs1)})`;
    case "ECALL": return "ecall";
  }
}
