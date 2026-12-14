import { describe, expect, it } from "vitest";
import { B_OPS, I_OPS, LOAD_OPS, R_OPS, SHIFT_OPS, STORE_OPS, decode, disasm, encode, regName } from "./isa";

describe("RV32IM encoding", () => {
  it("matches words taken from the RISC-V specification", () => {
    expect(encode("addi", { rd: 1, rs1: 0, imm: 5 })).toBe(0x00500093);
    expect(encode("jalr", { rd: 0, rs1: 1, imm: 0 })).toBe(0x00008067); // ret
    expect(encode("lui", { rd: 5, imm: 0x12345000 })).toBe(0x123452b7);
    expect(encode("ecall")).toBe(0x00000073);
    expect(encode("add", { rd: 3, rs1: 1, rs2: 2 })).toBe(0x002081b3);
    expect(encode("mul", { rd: 3, rs1: 1, rs2: 2 })).toBe(0x022081b3);
    expect(encode("sw", { rs1: 2, rs2: 1, imm: 8 })).toBe(0x00112423);
    expect(encode("lw", { rd: 1, rs1: 2, imm: 8 })).toBe(0x00812083);
  });

  it("decodes back every instruction it can encode", () => {
    const seen = new Set<string>();
    const check = (name: string, f: { rd?: number; rs1?: number; rs2?: number; imm?: number }) => {
      const d = decode(encode(name, f))!;
      expect(d, name).not.toBeNull();
      expect(d.name).toBe(name);
      seen.add(name);
      return d;
    };
    for (const name of Object.keys(R_OPS)) {
      const d = check(name, { rd: 5, rs1: 17, rs2: 30 });
      expect([d.rd, d.rs1, d.rs2]).toEqual([5, 17, 30]);
    }
    for (const imm of [-2048, -1, 0, 1, 2047]) {
      for (const name of Object.keys(I_OPS)) expect(check(name, { rd: 7, rs1: 31, imm }).imm).toBe(imm);
      for (const name of Object.keys(LOAD_OPS)) expect(check(name, { rd: 7, rs1: 31, imm }).imm).toBe(imm);
      for (const name of Object.keys(STORE_OPS)) {
        const d = check(name, { rs1: 9, rs2: 21, imm });
        expect([d.imm, d.rs1, d.rs2]).toEqual([imm, 9, 21]);
      }
      expect(check("jalr", { rd: 1, rs1: 6, imm }).imm).toBe(imm);
    }
    for (const imm of [0, 1, 17, 31]) for (const name of Object.keys(SHIFT_OPS)) expect(check(name, { rd: 3, rs1: 4, imm }).imm).toBe(imm);
    for (const imm of [-4096, -2, 0, 2, 2048, 4094]) for (const name of Object.keys(B_OPS)) expect(check(name, { rs1: 3, rs2: 4, imm }).imm).toBe(imm);
    for (const imm of [-1048576, -2, 2, 2048, 1048574]) expect(check("jal", { rd: 1, imm }).imm).toBe(imm);
    for (const imm of [0, 0x1000, 0x12345000, 0xfffff000]) for (const name of ["lui", "auipc"]) expect(check(name, { rd: 9, imm }).imm).toBe(imm | 0);
    check("ecall", {});
    const all = [...Object.keys(R_OPS), ...Object.keys(I_OPS), ...Object.keys(SHIFT_OPS), ...Object.keys(LOAD_OPS), ...Object.keys(STORE_OPS), ...Object.keys(B_OPS), "jal", "jalr", "lui", "auipc", "ecall"];
    expect([...seen].sort()).toEqual([...all].sort());
  });

  it("rejects words that are not valid instructions", () => {
    expect(decode(0)).toBeNull();
    expect(decode(0xffffffff)).toBeNull();
    expect(decode(0x00100073)).toBeNull(); // ebreak is not supported
    expect(decode(encode("jalr", { rd: 1, rs1: 2 }) | (1 << 12))).toBeNull(); // jalr needs funct3 = 0
    expect(decode(encode("srai", { rd: 1, rs1: 2, imm: 3 }) | (1 << 26))).toBeNull(); // bad shift funct7
    expect(decode((7 << 12) | 0x03)).toBeNull(); // load funct3 = 7
    expect(() => encode("nope")).toThrow(/Unknown instruction/);
  });

  it("writes readable assembly with ABI register names", () => {
    const text = (name: string, f: Parameters<typeof encode>[1]) => disasm(decode(encode(name, f))!);
    expect(text("add", { rd: 10, rs1: 11, rs2: 12 })).toBe("add a0, a1, a2");
    expect(text("addi", { rd: 2, rs1: 2, imm: -16 })).toBe("addi sp, sp, -16");
    expect(text("lw", { rd: 10, rs1: 8, imm: -12 })).toBe("lw a0, -12(s0)");
    expect(text("sw", { rs2: 1, rs1: 2, imm: 12 })).toBe("sw ra, 12(sp)");
    expect(text("beq", { rs1: 10, rs2: 0, imm: 8 })).toBe("beq a0, zero, +8");
    expect(text("jal", { rd: 1, imm: -20 })).toBe("jal ra, -20");
    expect(text("lui", { rd: 5, imm: 0x12345000 })).toBe("lui t0, 0x12345");
    expect(text("jalr", { rd: 0, rs1: 1, imm: 0 })).toBe("jalr zero, 0(ra)");
    expect(text("ecall", {})).toBe("ecall");
    expect(regName(8)).toBe("s0");
    expect(regName(31)).toBe("t6");
  });
});
