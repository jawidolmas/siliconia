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
  it("fault: memWrite stuck low makes sw a no-op", () => {
    const s = run("li x1, 42\nsw x1, 8(x0)\nlw x2, 8(x0)", "memwrite-stuck-low");
    expect([s.regs[1], s.regs[2], s.mem[2]]).toEqual([42, 0, 0]);
  });
  it("fault: memToReg stuck low makes lw return its own address", () => {
    const s = run("li x1, 42\nsw x1, 8(x0)\nlw x2, 8(x0)", "memtoreg-stuck-low");
    expect([s.regs[2], s.mem[2]]).toEqual([8, 42]);
  });
  it("fault: inverted branch falls through when it should jump and jumps when it should not", () => {
    const taken = run("li x1, 3\nli x2, 3\nbeq x1, x2, skip\nli x3, 1\nskip: li x4, 2", "branch-inverted");
    expect([taken.regs[3], taken.regs[4]]).toEqual([1, 2]);
    const notTaken = run("li x1, 1\nli x2, 2\nbeq x1, x2, skip\nli x3, 1\nskip: li x4, 2", "branch-inverted");
    expect([notTaken.regs[3], notTaken.regs[4]]).toEqual([0, 2]);
  });
  it("fault: sub acts as add, but add, addi and branches are unaffected", () => {
    const s = run("li x1, 9\nli x2, 4\nsub x3, x1, x2\nadd x4, x1, x2\nl: addi x2, x2, -1\nbne x2, x0, l", "alu-sub-as-add");
    expect([s.regs[3], s.regs[4], s.regs[2]]).toEqual([13, 13, 0]);
  });
  it("injected faults are reported in the event log", () => {
    const r = new Runner(cpuEngine, { source: "li x1, 1\nsw x1, 0(x0)", fault: "memwrite-stuck-low" });
    r.step(); r.step();
    const log = JSON.stringify(r.getSnapshot().frame.events);
    expect(log).toMatch(/memWrite is 0, so data memory was NOT updated/);
    expect(log).toMatch(/Injected fault: memWrite stuck at 0/);
  });
  it("halts on misaligned data access and on an infinite loop", () => {
    expect(run("lw x1, 2(x0)").error).toBeNull();
    const loop = run("l: j l");
    expect(loop.cycle).toBe(500);
  });
});