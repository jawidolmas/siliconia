import { describe, expect, it } from "vitest";
import { AsmError, assemble } from "./asm";
import { CODE_BASE } from "./memmap";

describe("assembler", () => {
  it("resolves forward and backward labels, comments and labels that share a line", () => {
    const p = assemble(`# count down
      start: addi t0, zero, 3   ; load
      loop:
      addi t0, t0, -1
      bne t0, zero, loop
      j done
      nop
      done: ret`);
    expect(p.words).toHaveLength(6);
    expect(p.listing[2]).toBe("bne t0, zero, -4");
    expect(p.listing[3]).toBe("jal zero, +8");
    expect(p.labels).toEqual({ start: CODE_BASE, loop: CODE_BASE + 4, done: CODE_BASE + 20 });
  });

  it("expands pseudo-instructions into real ones", () => {
    const words = (s: string) => assemble(s).words;
    expect(words("nop")).toEqual([0x00000013]);
    expect(words("ret")).toEqual([0x00008067]);
    expect(words("mv a0, a1")).toEqual(words("addi a0, a1, 0"));
    expect(words("not a0, a1")).toEqual(words("xori a0, a1, -1"));
    expect(words("neg a0, a1")).toEqual(words("sub a0, zero, a1"));
    expect(words("seqz a0, a1")).toEqual(words("sltiu a0, a1, 1"));
    expect(words("snez a0, a1")).toEqual(words("sltu a0, zero, a1"));
    expect(words("jr t0")).toEqual(words("jalr zero, t0, 0"));
    expect(words("jalr t0")).toEqual(words("jalr ra, t0, 0"));
    expect(words("jalr ra, 8(t0)")).toEqual(words("jalr ra, t0, 8"));
    expect(words("l: call l")).toEqual(words("l: jal ra, l"));
    expect(words("l: beqz a0, l")).toEqual(words("l: beq a0, zero, l"));
    expect(words("l: bgt a0, a1, l")).toEqual(words("l: blt a1, a0, l"));
    expect(words("l: bleu a0, a1, l")).toEqual(words("l: bgeu a1, a0, l"));
  });

  it("li uses one instruction for small values and lui plus addi for large ones", () => {
    expect(assemble("li t0, 5").words).toHaveLength(1);
    expect(assemble("li t0, -2048").words).toHaveLength(1);
    expect(assemble("li t0, 2048").words).toHaveLength(2);
    expect(assemble("li t0, 0x12345678").listing).toEqual(["lui t0, 0x12345", "addi t0, t0, 1656"]);
    // The low 12 bits are sign-extended, so the upper part is rounded up.
    expect(assemble("li t0, 0x80000fff").listing).toEqual(["lui t0, 0x80001", "addi t0, t0, -1"]);
  });

  it("tags every real instruction with its source line", () => {
    const p = assemble([{ text: "_start:" }, { text: "li a0, 100000", line: 4 }, { text: "addi a0, a0, 1", line: 5 }, { text: "ecall" }]);
    expect(p.srcLines).toEqual([4, 4, 5, null]);
  });

  it("reports mistakes with the line number and a hint", () => {
    const err = (src: string) => { try { assemble(src); } catch (e) { return e as AsmError; } throw new Error("expected an error"); };
    expect(err("nop\nfrob a0").message).toMatch(/^Line 2: Unknown instruction "frob"/);
    expect(err("addi q9, zero, 1").message).toMatch(/Unknown register "q9"/);
    expect(err("addi a0, zero, 5000").message).toMatch(/out of range \(-2048 to 2047\)/);
    expect(err("slli a0, a0, 32").message).toMatch(/Shift amount 32/);
    expect(err("a: nop\na: nop").message).toMatch(/Label "a" is defined twice/);
    expect(err("j nowhere").message).toMatch(/Unknown label "nowhere"/);
    expect(err("add a0, a1").message).toMatch(/"add" takes 3 operands/);
    expect(err("lw a0, 4").message).toMatch(/Expected offset\(register\)/);
    expect(err("lui a0, 0x100000").message).toMatch(/Upper immediate/);
    expect(err(`beq a0, a1, end\n${"nop\n".repeat(1100)}end: nop`).message).toMatch(/Branch offset .* is out of range/);
    expect(err("toString a0").message).toMatch(/Unknown instruction "tostring"/);
  });
});
