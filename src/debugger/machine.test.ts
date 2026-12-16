import { describe, expect, it } from "vitest";
import { assemble, type Program } from "./asm";
import { Machine, type FaultKind } from "./machine";
import { CODE_BASE, DATA_BASE, STACK_TOP, regionOf } from "./memmap";
import { Trace } from "./trace";

const EXIT = "\nli a7, 93\necall";
const run = (src: string, maxSteps?: number) => {
  const t = new Trace(assemble(src), maxSteps ? { maxSteps } : {});
  t.runToEnd();
  return t;
};
const ok = (src: string) => {
  const t = run(src + EXIT);
  expect(t.machine.fault, t.machine.fault?.message).toBeNull();
  return t.machine;
};
const faultOf = (src: string): { kind: FaultKind; t: Trace } => {
  const t = run(src);
  expect(t.machine.fault).not.toBeNull();
  return { kind: t.machine.fault!.kind, t };
};

describe("memory map", () => {
  it("classifies addresses", () => {
    expect(regionOf(0)).toBe("null");
    expect(regionOf(0xfff)).toBe("null");
    expect(regionOf(CODE_BASE, CODE_BASE + 8)).toBe("code");
    expect(regionOf(CODE_BASE + 8, CODE_BASE + 8)).toBe("unmapped");
    expect(regionOf(DATA_BASE)).toBe("data");
    expect(regionOf(0x20000)).toBe("heap");
    expect(regionOf(0x65000)).toBe("guard");
    expect(regionOf(STACK_TOP - 4)).toBe("stack");
    expect(regionOf(STACK_TOP)).toBe("unmapped");
  });
});

describe("machine: start state", () => {
  it("starts at the code base with sp at the top of the stack and gp at the data base", () => {
    const m = new Machine(assemble("nop"));
    expect(m.pc).toBe(CODE_BASE);
    expect(m.regs[2]).toBe(STACK_TOP);
    expect(m.regs[3]).toBe(DATA_BASE);
    expect(m.steps).toBe(0);
  });
});

describe("machine: arithmetic", () => {
  it("follows RISC-V semantics for multiply, divide, shifts and compares", () => {
    const m = ok(`li t0, -7
li t1, 2
div a1, t0, t1
rem a2, t0, t1
mul a3, t0, t1
li t2, 0x80000000
li t3, -1
div a4, t2, t3
rem a5, t2, t3
divu a6, t3, t1
remu s2, t3, t1
sra s3, t2, t1
srl s4, t2, t1
sltu s5, t1, t3
slt s6, t1, t3
sub s7, zero, t1
addi s8, t2, -1`);
    const r = (n: number) => m.regs[n];
    expect([r(11), r(12), r(13)]).toEqual([-3, -1, -14]);
    expect([r(14), r(15)]).toEqual([-2147483648, 0]); // overflow case: no trap
    expect([r(16), r(18)]).toEqual([2147483647, 1]);
    expect([r(19), r(20)]).toEqual([-536870912, 536870912]);
    expect([r(21), r(22), r(23)]).toEqual([1, 0, -2]);
    expect(r(24)).toBe(2147483647); // wraps
  });

  it("builds large constants with lui and addi", () => {
    const m = ok("li a1, 0x12345678\nli a2, 0x80000fff\nli a3, 4294967295");
    expect([m.regs[11], m.regs[12], m.regs[13]]).toEqual([0x12345678, -2147479553, -1]);
  });

  it("never changes x0", () => {
    const t = run("addi zero, zero, 5\nli t0, 3\nadd zero, t0, t0" + EXIT);
    expect(t.machine.regs[0]).toBe(0);
    expect(t.records()[0].reg).toBeNull();
    expect(t.records()[2].reg).toBeNull();
  });

  it("computes auipc from the pc", () => {
    const m = ok("nop\nauipc a1, 1");
    expect(m.regs[11]).toBe(CODE_BASE + 4 + 0x1000);
  });
});

describe("machine: loads and stores", () => {
  it("is little-endian and extends bytes and halves correctly", () => {
    const m = ok(`li s0, 0x10000
li t0, 0x11223344
sw t0, 0(s0)
lbu a1, 0(s0)
lbu a2, 3(s0)
lhu a3, 2(s0)
li t1, 0xff
sb t1, 4(s0)
lb a4, 4(s0)
lbu a5, 4(s0)
li t2, 0x8000
sh t2, 6(s0)
lh a6, 6(s0)
lhu s2, 6(s0)
lw s3, 4(s0)`);
    const r = (n: number) => m.regs[n];
    expect([r(11), r(12), r(13)]).toEqual([0x44, 0x11, 0x1122]);
    expect([r(14), r(15)]).toEqual([-1, 255]);
    expect([r(16), r(18)]).toEqual([-32768, 32768]);
    expect(r(19)).toBe(-2147483393);
  });

  it("can read the code region but not write it", () => {
    const m = ok("li s0, 0x1000\nlw a1, 0(s0)");
    expect(m.regs[11]).toBe(assemble("li s0, 0x1000\nlw a1, 0(s0)").words[0] | 0);
    expect(faultOf("li s0, 0x1000\nsw zero, 0(s0)").kind).toBe("write-code");
  });
});

describe("machine: faults stop the run at the faulting instruction and change nothing", () => {
  it("null pointer dereference", () => {
    const { kind, t } = faultOf("li a0, 9\nlw a0, 0(zero)");
    expect(kind).toBe("null-deref");
    expect(t.machine.fault!.message).toMatch(/Null pointer dereference/);
    expect(t.machine.pc).toBe(CODE_BASE + 4);
    expect(t.machine.regs[10]).toBe(9);
    expect(t.machine.steps).toBe(2);
    expect(t.records()[1].end).toBe("fault");
  });
  it("misaligned access", () => expect(faultOf("li s0, 0x10001\nlw a0, 0(s0)").kind).toBe("misaligned"));
  it("access to an unmapped address", () => {
    expect(faultOf("li s0, 0x8000\nlw a0, 0(s0)").kind).toBe("unmapped");
    expect(faultOf("lui s0, 128\nlw a0, 0(s0)").kind).toBe("unmapped");
  });
  it("access to the stack guard gap is reported as a stack overflow", () => expect(faultOf("lui s0, 0x65\nsw zero, 0(s0)").kind).toBe("stack-overflow"));
  it("jumping out of the code region", () => {
    const { kind, t } = faultOf("li s0, 0x10000\njalr zero, 0(s0)");
    expect(kind).toBe("exec");
    expect(t.machine.fault!.addr).toBe(DATA_BASE);
  });
  it("running off the end of the program", () => expect(faultOf("nop").kind).toBe("exec"));
  it("an illegal instruction word", () => {
    const p: Program = { words: [0xffffffff], listing: [""], srcLines: [null], labels: {} };
    const t = new Trace(p);
    t.runToEnd();
    expect(t.machine.fault!.kind).toBe("illegal");
  });
  it("division by zero", () => {
    const { kind, t } = faultOf("li a0, 5\nli a1, 0\ndiv a2, a0, a1");
    expect(kind).toBe("divide-by-zero");
    expect(t.machine.regs[12]).toBe(0);
  });
  it("an unknown environment call", () => expect(faultOf("li a7, 99\necall").kind).toBe("bad-ecall"));
  it("the trace cap, with a clear message", () => {
    const t = run("loop: j loop", 50);
    expect(t.machine.steps).toBe(50);
    expect(t.machine.fault!.kind).toBe("step-limit");
    expect(t.machine.fault!.message).toMatch(/Trace cap reached after 50 instructions/);
    expect(t.machine.exitCode).toBeNull();
  });
  it("a stopped machine does not step", () => {
    const m = run("nop").machine;
    expect(m.halted).toBe(true);
    expect(m.step()).toBeNull();
  });
});

describe("machine: environment calls", () => {
  it("prints numbers and characters, and exits with a code", () => {
    const m = run("li a0, -42\nli a7, 1\necall\nli a0, 65\nli a7, 2\necall\nli a0, 3\nli a7, 93\necall").machine;
    expect(m.out).toBe("-42A");
    expect(m.exitCode).toBe(3);
    expect(m.fault).toBeNull();
  });
});

describe("machine: events", () => {
  const src = [{ text: "jal ra, f", line: 1 }, { text: "li a7, 93" }, { text: "ecall" }, { text: "f:" }, { text: "li a0, 7", line: 10 }, { text: "ret", line: 11 }];
  it("records calls, returns and register writes with pc, source line and provenance", () => {
    const t = new Trace(assemble(src));
    t.runToEnd();
    const events = t.records().flatMap((r) => r.events);
    expect(events.map((e) => e.kind)).toEqual(["write", "call", "write", "return", "write", "exit"]);
    expect(events.every((e) => e.pc % 4 === 0 && e.pc >= CODE_BASE)).toBe(true);
    expect(events.find((e) => e.kind === "exit")!.provenance).toBe("runtime");
    expect(events.filter((e) => e.kind !== "exit").every((e) => e.provenance === "core")).toBe(true);
    expect(t.records().map((r) => r.line)).toEqual([1, 10, 11, null, null]);
    const w = events.find((e) => e.kind === "write" && e.detail.includes("a0"))!;
    expect([w.before, w.after, w.line]).toEqual([0, 7, 10]);
  });
  it("records the one data access of a load or store, for the cache view", () => {
    const t = run("li s0, 0x10000\nli t0, 9\nsw t0, 8(s0)\nlw t1, 8(s0)" + EXIT);
    const acc = t.records().flatMap((r) => (r.access ? [r.access] : []));
    expect(acc).toEqual([{ kind: "W", addr: DATA_BASE + 8, size: 4, value: 9 }, { kind: "R", addr: DATA_BASE + 8, size: 4, value: 9 }]);
  });
  it("calls and returns keep the stack balanced", () => {
    const m = ok("jal ra, f\nj end\nf: addi sp, sp, -16\nsw ra, 12(sp)\nlw ra, 12(sp)\naddi sp, sp, 16\nret\nend: nop");
    expect(m.regs[2]).toBe(STACK_TOP);
  });
});
