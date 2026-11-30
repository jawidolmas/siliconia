/** RV32I subset: encoding tables and decoder. */
export const R_OPS: Record<string, [number, number]> = {
  add: [0, 0], sub: [0, 0x20], sll: [1, 0], slt: [2, 0], sltu: [3, 0],
  xor: [4, 0], srl: [5, 0], sra: [5, 0x20], or: [6, 0], and: [7, 0],
};
export const I_OPS: Record<string, [number, number]> = {
  addi: [0, 0], slti: [2, 0], sltiu: [3, 0], xori: [4, 0], ori: [6, 0], andi: [7, 0],
  slli: [1, 0], srli: [5, 0], srai: [5, 0x20],
};
export const B_OPS: Record<string, number> = { beq: 0, bne: 1, blt: 4, bge: 5 };
export const OP = { R: 0x33, I: 0x13, LW: 0x03, SW: 0x23, B: 0x63, JAL: 0x6f, LUI: 0x37 } as const;

export type Fmt = "R" | "I" | "LW" | "SW" | "B" | "JAL" | "LUI";
export interface Decoded {
  word: number; fmt: Fmt; name: string;
  rd: number; rs1: number; rs2: number; imm: number;
}

export function decode(word: number): Decoded | null {
  const w = word | 0;
  const opcode = w & 0x7f, rd = (w >> 7) & 31, f3 = (w >> 12) & 7;
  const rs1 = (w >> 15) & 31, rs2 = (w >> 20) & 31, f7 = (w >>> 25) & 0x7f;
  const mk = (fmt: Fmt, name: string, imm: number): Decoded => ({ word: w >>> 0, fmt, name, rd, rs1, rs2, imm });
  switch (opcode) {
    case OP.R: {
      const e = Object.entries(R_OPS).find(([, [f, x]]) => f === f3 && x === f7);
      return e ? mk("R", e[0], 0) : null;
    }
    case OP.I: {
      const shift = f3 === 1 || f3 === 5;
      const e = Object.entries(I_OPS).find(([, [f, x]]) => f === f3 && (!shift || x === f7));
      return e ? mk("I", e[0], w >> 20) : null;
    }
    case OP.LW: return f3 === 2 ? mk("LW", "lw", w >> 20) : null;
    case OP.SW: return f3 === 2 ? mk("SW", "sw", ((w >> 25) << 5) | ((w >> 7) & 31)) : null;
    case OP.B: {
      const e = Object.entries(B_OPS).find(([, f]) => f === f3);
      const imm = ((w >> 31) << 12) | (((w >> 7) & 1) << 11) | (((w >> 25) & 0x3f) << 5) | (((w >> 8) & 0xf) << 1);
      return e ? mk("B", e[0], imm) : null;
    }
    case OP.JAL: {
      const imm = ((w >> 31) << 20) | (((w >> 12) & 0xff) << 12) | (((w >> 20) & 1) << 11) | (((w >> 21) & 0x3ff) << 1);
      return mk("JAL", "jal", imm);
    }
    case OP.LUI: return mk("LUI", "lui", w & 0xfffff000);
    default: return null;
  }
}
