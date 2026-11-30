import { describe, expect, it } from "vitest";
import { Runner } from "../../engine/runner";
import { cpuEngine } from "./engine";
import { REF_PROGRAMS } from "./programs";

describe("RV32I reference programs", () => {
  it("has ten programs", () => expect(REF_PROGRAMS).toHaveLength(10));

  for (const p of REF_PROGRAMS) {
    it(`${p.id}: ${p.title}`, () => {
      const r = new Runner(cpuEngine, { source: p.source, fault: "none" });
      for (let i = 0; i < 600 && !r.getSnapshot().frame.halted; i++) r.step();
      const s = r.getSnapshot().frame.state;
      expect(s.error).toBeNull();
      expect(s.cycle).toBeLessThan(500);
      expect(s.regs[0]).toBe(0);
      for (const [reg, v] of Object.entries(p.regs)) expect(s.regs[+reg], `x${reg}`).toBe(v);
      for (const [w, v] of Object.entries(p.mem ?? {})) expect(s.mem[+w], `mem[${w}]`).toBe(v);
    });
  }
});
