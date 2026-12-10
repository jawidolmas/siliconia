import { describe, expect, it } from "vitest";
import { Runner } from "../../engine/runner";
import { CIRCUITS, getCircuit } from "./circuits";
import { logicEngine, LOGIC_DEFAULT, type LogicConfig } from "./engine";
import { COL_PITCH, layoutNetlist } from "./layout";
import { evaluate, faultableNets, levels, validateNetlist, type Bit } from "./netlist";

const bitsOf = (names: string[], v: number) => Object.fromEntries(names.map((n, k) => [n, ((v >> (names.length - 1 - k)) & 1) as Bit]));
const cfg = (over: Partial<LogicConfig> = {}): LogicConfig => ({ ...LOGIC_DEFAULT, ...over });

describe("circuit library", () => {
  it("has unique ids and valid netlists", () => {
    expect(new Set(CIRCUITS.map((c) => c.id)).size).toBe(CIRCUITS.length);
    for (const c of CIRCUITS) expect(() => validateNetlist(c.netlist), c.id).not.toThrow();
  });

  for (const c of CIRCUITS) {
    it(`${c.id}: gates match the textbook function on every input row`, () => {
      const names = c.netlist.inputs;
      for (let v = 0; v < 1 << names.length; v++) {
        const i = bitsOf(names, v);
        const nets = evaluate(c.netlist, i);
        const ref = c.reference(i);
        for (const o of c.netlist.outputs) expect(nets[o], `${c.id} row ${v} output ${o}`).toBe(ref[o]);
      }
    });
  }

  it("rejects a malformed netlist", () => {
    expect(() => validateNetlist({ inputs: ["A"], outputs: ["Y"], gates: [{ type: "AND", out: "Y", in: ["A", "Z"] }] })).toThrow();
    expect(() => validateNetlist({ inputs: ["A"], outputs: ["Y"], gates: [{ type: "NOT", out: "Y", in: ["A", "A"] }] })).toThrow();
  });
});

describe("engine sweep", () => {
  for (const c of CIRCUITS) {
    for (const order of ["gray", "binary"] as const) {
      it(`${c.id} (${order}) visits every row exactly once and halts`, () => {
        const r = new Runner(logicEngine, cfg({ circuit: c.id, order }));
        const total = 1 << c.netlist.inputs.length;
        const seen = new Set<number>([r.getSnapshot().frame.state.vector]);
        let guard = 0;
        while (!r.getSnapshot().frame.halted && guard++ < 1000) {
          r.step();
          seen.add(r.getSnapshot().frame.state.vector);
        }
        expect(seen.size).toBe(total);
        expect(r.getSnapshot().frame.state.cycle).toBe(total - 1);
        expect(r.getSnapshot().frame.halted).toBe(true);
      });
    }
  }

  it("gray order flips exactly one input per step", () => {
    const r = new Runner(logicEngine, cfg({ circuit: "mux4", order: "gray", start: 21 }));
    let prev = r.getSnapshot().frame.state.vector;
    for (let k = 0; k < 20; k++) {
      r.step();
      const v = r.getSnapshot().frame.state.vector;
      const diff = v ^ prev;
      expect(diff && (diff & (diff - 1)) === 0).toBeTruthy();
      prev = v;
    }
  });

  it("starts at the requested input row", () => {
    for (const order of ["gray", "binary"] as const) {
      const s = logicEngine.init(cfg({ circuit: "full-adder", order, start: 0b101 }));
      expect(s.vector).toBe(0b101);
      expect(s.inputs).toEqual({ A: 1, B: 0, CIN: 1 });
      expect(s.outputs).toEqual({ COUT: 1, SUM: 0 });
    }
  });

  it("reports changed nets and events that match the real change", () => {
    const s0 = logicEngine.init(cfg({ circuit: "full-adder", order: "binary", start: 0 }));
    const { state, events } = logicEngine.step(s0);
    for (const n of Object.keys(state.nets)) expect(state.changed.includes(n)).toBe(state.nets[n] !== s0.nets[n]);
    expect(events.some((e) => e.kind === "input")).toBe(true);
    expect(events[events.length - 1]?.component).toBe("outputs");
  });

  it("step back returns the exact earlier state, and replay is identical", () => {
    const r = new Runner(logicEngine, cfg({ circuit: "adder2" }));
    const s0 = r.getSnapshot().frame.state;
    r.step(); r.step(); r.step();
    const after = r.getSnapshot().frame;
    r.back(); r.back(); r.back();
    expect(r.getSnapshot().frame.state).toEqual(s0);
    r.step(); r.step(); r.step();
    expect(r.getSnapshot().frame).toEqual(after);
  });

  it("state survives a JSON round trip", () => {
    const s = logicEngine.step(logicEngine.init(cfg({ circuit: "decoder2to4" }))).state;
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it("falls back safely on a bad saved config", () => {
    const s = logicEngine.init({ circuit: "nope", order: "weird" as never, start: 9999, stuckNet: "ghost", stuckValue: 7 });
    expect(s.circuit).toBe(getCircuit("nope").id);
    expect(s.stuck).toBeNull();
    expect(s.vector).toBeLessThan(s.total);
  });
});

describe("stuck-at faults", () => {
  it("flags mismatches against the reference and shows them in the table", () => {
    const s = logicEngine.init(cfg({ circuit: "full-adder", stuckNet: "p", stuckValue: 0 }));
    expect(s.stuck).toEqual({ net: "p", value: 0 });
    expect(s.table.some((t, i) => t !== s.refTable[i])).toBe(true);
  });

  it("every fault on every circuit is either harmless or visible in the table", () => {
    for (const c of CIRCUITS) {
      for (const net of faultableNets(c.netlist)) {
        for (const value of [0, 1]) {
          const s = logicEngine.init(cfg({ circuit: c.id, stuckNet: net, stuckValue: value }));
          const differs = s.table.some((t, i) => t !== s.refTable[i]);
          let direct = false;
          for (let v = 0; v < s.total; v++) {
            const i = bitsOf(c.netlist.inputs, v);
            const nets = evaluate(c.netlist, i, { net, value: value as Bit });
            const ref = c.reference(i);
            if (c.netlist.outputs.some((o) => nets[o] !== ref[o])) direct = true;
          }
          expect(differs).toBe(direct);
        }
      }
    }
  });

  it("no fault means no mismatches anywhere", () => {
    for (const c of CIRCUITS) {
      const s = logicEngine.init(cfg({ circuit: c.id }));
      expect(s.table).toEqual(s.refTable);
      expect(s.mismatch).toEqual([]);
    }
  });
});

describe("layout", () => {
  for (const c of CIRCUITS) {
    it(`${c.id}: nodes do not overlap and wires run left to right`, () => {
      const lay = layoutNetlist(c.netlist);
      const lv = levels(c.netlist);
      const byCol = new Map<number, typeof lay.nodes>();
      for (const n of lay.nodes) byCol.set(n.col, [...(byCol.get(n.col) ?? []), n]);
      for (const col of byCol.values()) {
        const s = [...col].sort((a, b) => a.y - b.y);
        for (let k = 1; k < s.length; k++) expect(s[k]!.y).toBeGreaterThanOrEqual(s[k - 1]!.y + s[k - 1]!.h);
      }
      for (const g of c.netlist.gates) expect(lay.nodes.find((n) => n.id === `g:${g.out}`)?.col).toBe(lv[g.out]);
      for (const w of lay.wires) {
        for (let k = 1; k < w.points.length; k++) expect(w.points[k]![0]).toBeGreaterThanOrEqual(w.points[k - 1]![0]);
        for (const p of w.points) expect(Number.isFinite(p[0] + p[1])).toBe(true);
      }
      const gatePins = c.netlist.gates.reduce((s, g) => s + g.in.length, 0);
      const real = lay.wires.filter((w) => !w.id.startsWith("thru:"));
      const dummies = lay.wires.filter((w) => w.id.startsWith("thru:")).length;
      expect(real.length).toBe(gatePins + c.netlist.outputs.length + dummies);
      expect(lay.width).toBeGreaterThan(COL_PITCH);
    });
  }
});
