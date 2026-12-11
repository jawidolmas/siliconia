import { describe, expect, it } from "vitest";
import { Runner } from "../../engine/runner";
import { CIRCUITS, getCircuit, techCircuit } from "../logic/circuits";
import { layoutNetlist } from "../logic/layout";
import { evaluate, validateNetlist, type Bit } from "../logic/netlist";
import { isTech, mapNetlist, metricsOf, TECHS } from "../logic/techmap";
import { compareTechs, matchesOriginal, techEngine, TECH_DEFAULT } from "./engine";

const rows = (names: string[]) => Array.from({ length: 1 << names.length }, (_, v) => Object.fromEntries(names.map((n, k) => [n, ((v >> (names.length - 1 - k)) & 1) as Bit])));

describe("every mapping is the same function", () => {
  for (const c of CIRCUITS) {
    for (const t of TECHS) {
      it(`${c.id} as ${t.id}: valid netlist, same inputs and outputs, equal on every row`, () => {
        const nl = mapNetlist(c.netlist, t.id);
        expect(() => validateNetlist(nl)).not.toThrow();
        expect(nl.inputs).toEqual(c.netlist.inputs);
        expect(nl.outputs).toEqual(c.netlist.outputs);
        for (const i of rows(c.netlist.inputs)) {
          const got = evaluate(nl, i);
          const want = c.reference(i);
          for (const o of c.netlist.outputs) expect(got[o], `${c.id}/${t.id} ${JSON.stringify(i)} ${o}`).toBe(want[o]);
        }
        expect(matchesOriginal(c, nl)).toBe(true);
      });
    }
  }
});

describe("each technology only uses its own cells", () => {
  for (const c of CIRCUITS) {
    it(`${c.id}: NAND-only and NOR-only really are`, () => {
      expect(mapNetlist(c.netlist, "nand").gates.every((g) => g.type === "NAND")).toBe(true);
      expect(mapNetlist(c.netlist, "nor").gates.every((g) => g.type === "NOR")).toBe(true);
    });

    it(`${c.id}: no two NAND or NOR gates are identical, and nothing is left unused`, () => {
      for (const tech of ["nand", "nor"] as const) {
        const nl = mapNetlist(c.netlist, tech);
        const keys = nl.gates.map((g) => [...g.in].sort().join(","));
        expect(new Set(keys).size).toBe(keys.length);
        const read = new Set(nl.gates.flatMap((g) => g.in));
        for (const g of nl.gates) expect(read.has(g.out) || nl.outputs.includes(g.out), `${tech} ${c.id}: ${g.out} is unused`).toBe(true);
      }
    });

    for (const k of [2, 3, 4]) {
      it(`${c.id}: LUT${k} cells never exceed ${k} inputs and never outnumber the original gates split into two-input gates`, () => {
        const nl = mapNetlist(c.netlist, `lut${k}` as "lut2");
        expect(nl.gates.every((g) => g.type === "LUT" && g.in.length <= k && g.lut !== undefined)).toBe(true);
        // A gate with n inputs is at most n - 1 two-input gates, plus an inverter for NAND and NOR with more than two inputs.
        const twoInput = c.netlist.gates.reduce((s, g) => s + Math.max(1, g.in.length - 1) + ((g.type === "NAND" || g.type === "NOR") && g.in.length > 2 ? 1 : 0), 0);
        expect(nl.gates.length).toBeLessThanOrEqual(twoInput);
      });
    }

    it(`${c.id}: bigger LUTs never need more cells`, () => {
      const n = [2, 3, 4].map((k) => mapNetlist(c.netlist, `lut${k}` as "lut2").gates.length);
      expect(n[1]).toBeLessThanOrEqual(n[0] as number);
      expect(n[2]).toBeLessThanOrEqual(n[1] as number);
    });
  }
});

describe("known results, pinned to the mappers", () => {
  const count = (id: string, tech: string) => metricsOf(getCircuit(`${id}@${tech}`).netlist).gates;
  it("the full adder maps to the classic nine NAND gates", () => expect(count("full-adder", "nand")).toBe(9));
  it("the 2:1 multiplexer maps to four NAND gates", () => expect(count("mux2", "nand")).toBe(4));
  it("the half adder maps to five NAND gates", () => expect(count("half-adder", "nand")).toBe(5));
  it("a full adder needs two LUT3, one for the sum and one for the carry", () => {
    expect(count("full-adder", "lut3")).toBe(2);
    expect(count("full-subtractor", "lut3")).toBe(2);
  });
  it("a LUT3 holds the right truth table: the full adder sum is 0x96, the carry is 0xE8", () => {
    const nl = getCircuit("full-adder@lut3").netlist;
    expect(nl.gates.find((g) => g.out === "SUM")?.lut).toBe(0x96);
    expect(nl.gates.find((g) => g.out === "COUT")?.lut).toBe(0xe8);
  });
  it("LUT configuration bits count the full size of every cell, even when a cell uses fewer inputs", () => {
    const m = metricsOf(getCircuit("adder2@lut4").netlist);
    expect(m.lutBits).toBe(m.gates * 16);
    expect(getCircuit("adder2@lut4").netlist.gates.every((g) => g.size === 4)).toBe(true);
  });
  it("one LUT4 covers the 2:1 multiplexer", () => expect(count("mux2", "lut4")).toBe(1));
  it("the as-designed technology is the original netlist", () => expect(mapNetlist(CIRCUITS[0]!.netlist, "std")).toEqual(CIRCUITS[0]!.netlist));
});

describe("metrics", () => {
  it("count gates, input pins, depth and LUT bits from the netlist", () => {
    const m = metricsOf(getCircuit("full-adder").netlist);
    expect(m).toEqual({ gates: 5, pins: 10, depth: 3, lutBits: 0 });
    expect(metricsOf(getCircuit("full-adder@lut3").netlist)).toEqual({ gates: 2, pins: 6, depth: 1, lutBits: 16 });
  });
});

describe("circuit ids", () => {
  it("understands id@tech and falls back safely", () => {
    expect(getCircuit("mux2@nand").id).toBe("mux2@nand");
    expect(getCircuit("mux2@bogus").id).toBe("mux2");
    expect(getCircuit("nope@nand").id.endsWith("@nand")).toBe(true);
    expect(techCircuit(getCircuit("mux2"), "nand")).toBe(techCircuit(getCircuit("mux2"), "nand"));
    expect(TECHS.every((t) => isTech(t.id))).toBe(true);
  });
});

describe("tech lab engine", () => {
  it("runs a mapped circuit through the shared sweep and keeps the comparison", () => {
    const r = new Runner(techEngine, TECH_DEFAULT);
    const s0 = r.getSnapshot().frame.state;
    expect(s0.base).toBe("full-adder");
    expect(s0.tech).toBe("nand");
    expect(s0.compare).toHaveLength(TECHS.length);
    expect(s0.compare.every((row) => row.equivalent)).toBe(true);
    let g = 0;
    while (!r.getSnapshot().frame.halted && g++ < 100) r.step();
    const end = r.getSnapshot().frame.state;
    expect(end.cycle).toBe(7);
    expect(end.compare).toEqual(s0.compare);
    expect(end.mismatch).toEqual([]);
  });

  it("every row of the comparison matches the mapped netlist", () => {
    for (const c of CIRCUITS) {
      for (const row of compareTechs(c.id)) {
        expect(row.equivalent).toBe(true);
        expect({ gates: row.gates, pins: row.pins, depth: row.depth, lutBits: row.lutBits }).toEqual(metricsOf(getCircuit(`${c.id}@${row.tech}`).netlist));
      }
    }
  });

  it("steps back to the exact state and is JSON safe", () => {
    const r = new Runner(techEngine, { ...TECH_DEFAULT, circuit: "adder2@lut4" });
    const s0 = r.getSnapshot().frame.state;
    for (let i = 0; i < 5; i++) r.step();
    for (let i = 0; i < 5; i++) r.back();
    expect(r.getSnapshot().frame.state).toEqual(s0);
    expect(JSON.parse(JSON.stringify(s0))).toEqual(s0);
  });

  it("a stuck-at fault in a mapped circuit shows as a mismatch with the original function", () => {
    const s = techEngine.init({ ...TECH_DEFAULT, circuit: "full-adder@lut3", stuckNet: "SUM", stuckValue: 0 });
    expect(s.stuck).toEqual({ net: "SUM", value: 0 });
    expect(s.table.some((t, i) => t !== s.refTable[i])).toBe(true);
  });
});

describe("mapped circuits can be drawn", () => {
  for (const c of CIRCUITS) {
    for (const t of TECHS) {
      it(`${c.id}@${t.id}: layout is finite and nodes do not overlap`, () => {
        const nl = techCircuit(c, t.id).netlist;
        const lay = layoutNetlist(nl);
        expect(lay.nodes.filter((n) => n.kind === "gate")).toHaveLength(nl.gates.length);
        for (const w of lay.wires) for (const p of w.points) expect(Number.isFinite(p[0] + p[1])).toBe(true);
        const byCol = new Map<number, typeof lay.nodes>();
        for (const n of lay.nodes) byCol.set(n.col, [...(byCol.get(n.col) ?? []), n]);
        for (const col of byCol.values()) {
          const s = [...col].sort((a, b) => a.y - b.y);
          for (let k = 1; k < s.length; k++) expect(s[k]!.y).toBeGreaterThanOrEqual(s[k - 1]!.y + s[k - 1]!.h);
        }
      });
    }
  }
});
