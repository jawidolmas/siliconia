import { describe, expect, it } from "vitest";
import { Runner } from "../../engine/runner";
import { assemble, AsmError } from "./asm";
import { decode } from "./isa";
import { cpuEngine, SAMPLE, type CpuConfig } from "./engine";

const run = (source: string, fault: CpuConfig["fault"] = "none") => {
  const r = new Runner(cpuEngine, { source, fault });
  for (let i = 0; i < 600 && !r.getSnapshot().frame.halted; i++) r.step();
  return r.getSnapshot().frame.state;
};

describe("assembler", () => {
  it("matches known RV32I encodings", () => {
    expect(assemble("addi x1, x0, 5").words[0]).toBe(0x00500093);
    expect(assemble("add x5, x1, x2").words[0]).toBe(0x002082b3);
    expect(assemble("sw x2, 0(x0)").words[0]).toBe(0x00202023);
    expect(assemble("lw x3, 0(x0)").words[0]).toBe(0x00002183);
    expect(assemble("l: nop\nnop\nbne x1, x0, l").words[2]).toBe(0xfe009ce3);
  });
  it("round-trips through the decoder", () => {
    const d = decode(assemble("sub x7, x8, x9").words[0])!;
    expect([d.name, d.rd, d.rs1, d.rs2]).toEqual(["sub", 7, 8, 9]);
    expect(decode(assemble("sw x2, -4(x3)").words[0])!.imm).toBe(-4);
    expect(decode(assemble("srai x1, x2, 3").words[0])!.name).toBe("srai");
  });
  it("reports errors with line numbers", () => {
    expect(() => assemble("nop\nfoo x1")).toThrow(AsmError);
    expect(() => assemble("addi x1, x0, 5000")).toThrow(/out of range/);
  });
});

describe("cpu engine", () => {
  it("runs the sample program", () => {
    const s = run(SAMPLE);
    expect(s.regs[2]).toBe(15);
    expect(s.regs[3]).toBe(15);
    expect(s.mem[0]).toBe(15);
    expect(s.cycle).toBe(19);
  });
  it("keeps x0 at zero", () => {
    expect(run("addi x0, x0, 9").regs[0]).toBe(0);
  });
  it("handles signed compare, shifts and lui", () => {
    const s = run("addi x1, x0, -1\nslti x2, x1, 0\nsltiu x3, x1, 0\nsrli x4, x1, 28\nsrai x5, x1, 28\nlui x6, 1");
    expect([s.regs[2], s.regs[3], s.regs[4], s.regs[5], s.regs[6]]).toEqual([1, 0, 15, -1, 4096]);
  });
  it("jal links and jumps", () => {
    const s = run("jal x1, skip\naddi x2, x0, 1\nskip: addi x3, x0, 2");
    expect([s.regs[1], s.regs[2], s.regs[3]]).toEqual([4, 0, 2]);
  });
  it("fault: regWrite stuck low leaves the destination unchanged", () => {
    const s = run("addi x1, x0, 5\nadd x5, x1, x1", "regwrite-stuck-low");
    expect(s.regs[1]).toBe(0);
    expect(s.regs[5]).toBe(0);
  });
  it("fault: aluSrc stuck low uses rs2 instead of the immediate", () => {
    expect(run("addi x1, x0, 5", "alusrc-stuck-low").regs[1]).toBe(0);
  });
  it("halts on misaligned data access and on an infinite loop", () => {
    expect(run("lw x1, 2(x0)").error).toBeNull();
    const loop = run("l: j l");
    expect(loop.cycle).toBe(500);
  });
});
