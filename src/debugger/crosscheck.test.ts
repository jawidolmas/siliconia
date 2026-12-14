import { describe, expect, it } from "vitest";
import { Runner } from "../engine/runner";
import { assemble as labAssemble } from "../labs/cpu/asm";
import { cpuEngine } from "../labs/cpu/engine";
import { REF_PROGRAMS } from "../labs/cpu/programs";
import { assemble } from "./asm";
import { Machine } from "./machine";
import { CODE_BASE, type Region } from "./memmap";
import { Trace } from "./trace";

/**
 * Differential test: the debugger's machine against the CPU lab, instruction by instruction, on the ten
 * reference programs the lab already ships. The lab keeps its 256-byte data memory at address 0, so this
 * machine maps that window as data for the test. Nothing else differs except the link register of jal,
 * which holds an absolute address here (the code starts at CODE_BASE, not 0).
 */
class LabWindowMachine extends Machine {
  protected override regionAt(addr: number): Region {
    return addr < 256 ? "data" : super.regionAt(addr);
  }
}

describe("debugger machine against the CPU lab", () => {
  it("assembles every shared instruction to the same word", () => {
    for (const p of REF_PROGRAMS) expect(assemble(p.source).words, p.id).toEqual(labAssemble(p.source).words);
  });

  for (const p of REF_PROGRAMS) {
    it(`${p.id}: identical pc, registers and memory after every instruction`, () => {
      const lab = new Runner(cpuEngine, { source: p.source, fault: "none" });
      const trace = new Trace(assemble(p.source));
      const mine = new LabWindowMachine(assemble(p.source));
      mine.regs[2] = 0; // the lab starts with every register at zero; this machine presets sp and gp
      mine.regs[3] = 0;
      // Drive the trace's machine through the subclass: replace it with one that maps the lab's window.
      (trace as unknown as { machine: Machine }).machine = mine;
      const linkAdjust = p.id === "lui-jal" ? 5 : -1;

      let steps = 0;
      while (!lab.getSnapshot().frame.halted) {
        lab.step();
        expect(trace.forward(), `${p.id}: step ${steps + 1}`).not.toBeNull();
        steps++;
        const s = lab.getSnapshot().frame.state;
        expect(mine.pc - CODE_BASE, `${p.id}: pc after step ${steps}`).toBe(s.pc);
        for (let r = 1; r < 32; r++) {
          const want = r === linkAdjust && s.regs[r] !== 0 ? s.regs[r] + CODE_BASE : s.regs[r];
          expect(mine.regs[r], `${p.id}: x${r} after step ${steps}`).toBe(want);
        }
        const dv = new DataView(mine.mem.buffer);
        for (let w = 0; w < 64; w++) expect(dv.getInt32(w * 4, true), `${p.id}: mem[${w}] after step ${steps}`).toBe(s.mem[w]);
      }
      expect(steps).toBe(lab.getSnapshot().frame.state.cycle);
      expect(mine.steps).toBe(steps);
      // The lab stops when the pc passes the last instruction. This machine would fault on the next fetch.
      expect(trace.forward()!.fault!.kind).toBe("exec");

      // And the lab's own hand-derived expectations hold here too.
      for (const [reg, v] of Object.entries(p.regs)) {
        const want = +reg === linkAdjust ? v + CODE_BASE : v;
        expect(mine.regs[+reg], `x${reg}`).toBe(want);
      }
      const dv = new DataView(mine.mem.buffer);
      for (const [w, v] of Object.entries(p.mem ?? {})) expect(dv.getInt32(+w * 4, true), `mem[${w}]`).toBe(v);
    });
  }
});
