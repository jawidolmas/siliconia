import { describe, expect, it } from "vitest";
import { compile } from "./cc";
import { cpuView } from "./cpu";
import { REF_C_PROGRAMS } from "./programs";
import { Trace } from "./trace";

describe("datapath view of a trace", () => {
  it("agrees with the machine on every instruction of every reference program", () => {
    let checked = 0;
    for (const p of REF_C_PROGRAMS) {
      const t = new Trace(compile(p.source).program, { maxSteps: 3000 });
      let r;
      while ((r = t.forward())) {
        const v = cpuView(r, t.machine.regs);
        if (!v) continue;
        const d = v.state.last!;
        if (d.memAddr !== null) expect(d.aluResult >>> 0).toBe(d.memAddr);
        if (d.wrote && !v.direct && !d.ctrl.memToReg && d.name !== "ecall") expect(d.aluResult).toBe(d.wbValue);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("draws nothing for a faulting instruction", () => {
    const t = new Trace(compile("int main(void) { int *p = 0; return *p; }").program);
    t.runToEnd();
    expect(cpuView(t.records()[t.length - 1], t.machine.regs)).toBeNull();
  });
});
