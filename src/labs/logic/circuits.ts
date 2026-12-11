import type { Bit, Gate, GateType, Netlist } from "./netlist";
import { TECHS, isTech, mapNetlist, type TechId } from "./techmap";

export type Signals = Record<string, Bit>;

export interface Circuit {
  id: string;
  title: string;
  group: string;
  summary: string;
  netlist: Netlist;
  /** The textbook function, written independently of the gates. Tests prove the gates match it on every input row. */
  reference(i: Signals): Signals;
  /** One sentence for the "What happened" panel. Uses only the values it is given. */
  describe(i: Signals, o: Signals): string;
}

const G = (type: GateType, out: string, ...ins: string[]): Gate => ({ type, out, in: ins });
const b = (v: boolean | number): Bit => (v ? 1 : 0);
const at = (s: Signals, k: string): Bit => s[k] ?? 0;

const mux2: Circuit = {
  id: "mux2",
  title: "2:1 multiplexer",
  group: "Selectors",
  summary: "The select line S lets exactly one of two data inputs reach Y.",
  netlist: {
    inputs: ["D0", "D1", "S"],
    outputs: ["Y"],
    gates: [G("NOT", "nS", "S"), G("AND", "a0", "D0", "nS"), G("AND", "a1", "D1", "S"), G("OR", "Y", "a0", "a1")],
  },
  reference: (i) => ({ Y: at(i, "S") === 1 ? at(i, "D1") : at(i, "D0") }),
  describe: (i, o) => `S = ${at(i, "S")} selects D${at(i, "S")}, which is ${at(i, at(i, "S") ? "D1" : "D0")}, so Y = ${at(o, "Y")}.`,
};

const mux4: Circuit = {
  id: "mux4",
  title: "4:1 multiplexer",
  group: "Selectors",
  summary: "Two select lines S1 S0 choose one of four data inputs. Each AND gate is open for exactly one select pattern.",
  netlist: {
    inputs: ["D0", "D1", "D2", "D3", "S1", "S0"],
    outputs: ["Y"],
    gates: [
      G("NOT", "nS1", "S1"),
      G("NOT", "nS0", "S0"),
      G("AND", "a0", "D0", "nS1", "nS0"),
      G("AND", "a1", "D1", "nS1", "S0"),
      G("AND", "a2", "D2", "S1", "nS0"),
      G("AND", "a3", "D3", "S1", "S0"),
      G("OR", "Y", "a0", "a1", "a2", "a3"),
    ],
  },
  reference: (i) => ({ Y: at(i, `D${at(i, "S1") * 2 + at(i, "S0")}`) }),
  describe: (i, o) => {
    const k = at(i, "S1") * 2 + at(i, "S0");
    return `S1 S0 = ${at(i, "S1")}${at(i, "S0")} selects D${k}, which is ${at(i, `D${k}`)}, so Y = ${at(o, "Y")}.`;
  },
};

const decoder: Circuit = {
  id: "decoder2to4",
  title: "2-to-4 decoder with enable",
  group: "Selectors",
  summary: "Two address bits raise exactly one of four output lines, but only while EN is high.",
  netlist: {
    inputs: ["A1", "A0", "EN"],
    outputs: ["Y3", "Y2", "Y1", "Y0"],
    gates: [
      G("NOT", "nA1", "A1"),
      G("NOT", "nA0", "A0"),
      G("AND", "Y0", "EN", "nA1", "nA0"),
      G("AND", "Y1", "EN", "nA1", "A0"),
      G("AND", "Y2", "EN", "A1", "nA0"),
      G("AND", "Y3", "EN", "A1", "A0"),
    ],
  },
  reference: (i) => {
    const k = at(i, "A1") * 2 + at(i, "A0");
    return { Y3: b(at(i, "EN") && k === 3), Y2: b(at(i, "EN") && k === 2), Y1: b(at(i, "EN") && k === 1), Y0: b(at(i, "EN") && k === 0) };
  },
  describe: (i) => (at(i, "EN") === 0 ? "EN is low, so every output stays 0 whatever the address is." : `A1 A0 = ${at(i, "A1")}${at(i, "A0")} raises Y${at(i, "A1") * 2 + at(i, "A0")}.`),
};

const encoder: Circuit = {
  id: "encoder4to2",
  title: "4-to-2 priority encoder",
  group: "Selectors",
  summary: "Reports the number of the highest input that is high. V says whether any input is high at all.",
  netlist: {
    inputs: ["D3", "D2", "D1", "D0"],
    outputs: ["Y1", "Y0", "V"],
    gates: [G("NOT", "nD2", "D2"), G("AND", "t", "nD2", "D1"), G("OR", "Y1", "D3", "D2"), G("OR", "Y0", "D3", "t"), G("OR", "V", "D3", "D2", "D1", "D0")],
  },
  reference: (i) => {
    const k = at(i, "D3") ? 3 : at(i, "D2") ? 2 : at(i, "D1") ? 1 : 0;
    return { Y1: b(k >> 1), Y0: b(k & 1), V: b(at(i, "D3") || at(i, "D2") || at(i, "D1") || at(i, "D0")) };
  },
  describe: (_i, o) => (at(o, "V") === 0 ? "No input is high, so V = 0 and Y1 Y0 carry no meaning." : `The highest high input is D${at(o, "Y1") * 2 + at(o, "Y0")}, so Y1 Y0 = ${at(o, "Y1")}${at(o, "Y0")}. Lower inputs are ignored.`),
};

const halfAdder: Circuit = {
  id: "half-adder",
  title: "Half adder",
  group: "Arithmetic",
  summary: "Adds two bits. XOR gives the sum bit, AND gives the carry.",
  netlist: { inputs: ["A", "B"], outputs: ["C", "S"], gates: [G("XOR", "S", "A", "B"), G("AND", "C", "A", "B")] },
  reference: (i) => {
    const t = at(i, "A") + at(i, "B");
    return { C: b(t >> 1), S: b(t & 1) };
  },
  describe: (i, o) => `${at(i, "A")} + ${at(i, "B")} = ${at(i, "A") + at(i, "B")}, written C S = ${at(o, "C")}${at(o, "S")}.`,
};

const fullAdder: Circuit = {
  id: "full-adder",
  title: "Full adder",
  group: "Arithmetic",
  summary: "Adds A, B and a carry in. p = A xor B decides whether the carry in is passed on or not.",
  netlist: {
    inputs: ["A", "B", "CIN"],
    outputs: ["COUT", "SUM"],
    gates: [G("XOR", "p", "A", "B"), G("XOR", "SUM", "p", "CIN"), G("AND", "g", "A", "B"), G("AND", "h", "p", "CIN"), G("OR", "COUT", "g", "h")],
  },
  reference: (i) => {
    const t = at(i, "A") + at(i, "B") + at(i, "CIN");
    return { COUT: b(t >> 1), SUM: b(t & 1) };
  },
  describe: (i, o) => {
    const t = at(i, "A") + at(i, "B") + at(i, "CIN");
    return `${at(i, "A")} + ${at(i, "B")} + ${at(i, "CIN")} = ${t}, written COUT SUM = ${at(o, "COUT")}${at(o, "SUM")}.`;
  },
};

const fullSubtractor: Circuit = {
  id: "full-subtractor",
  title: "Full subtractor",
  group: "Arithmetic",
  summary: "Computes A - B - BIN. A borrow out means the answer went below zero and had to borrow from the next column.",
  netlist: {
    inputs: ["A", "B", "BIN"],
    outputs: ["BOUT", "DIFF"],
    gates: [
      G("XOR", "d", "A", "B"),
      G("XOR", "DIFF", "d", "BIN"),
      G("NOT", "nA", "A"),
      G("AND", "t1", "nA", "B"),
      G("NOT", "nd", "d"),
      G("AND", "t2", "nd", "BIN"),
      G("OR", "BOUT", "t1", "t2"),
    ],
  },
  reference: (i) => {
    const t = at(i, "A") - at(i, "B") - at(i, "BIN");
    return { BOUT: b(t < 0), DIFF: b(t & 1) };
  },
  describe: (i, o) => {
    const t = at(i, "A") - at(i, "B") - at(i, "BIN");
    return `${at(i, "A")} - ${at(i, "B")} - ${at(i, "BIN")} = ${t}, so BOUT DIFF = ${at(o, "BOUT")}${at(o, "DIFF")}${t < 0 ? " (a borrow was needed)" : ""}.`;
  },
};

const adder2: Circuit = {
  id: "adder2",
  title: "2-bit ripple-carry adder",
  group: "Arithmetic",
  summary: "Two full adders in a row. The carry out of bit 0 ripples into bit 1, which is why the longest path grows with the word size.",
  netlist: {
    inputs: ["A1", "A0", "B1", "B0", "CIN"],
    outputs: ["COUT", "S1", "S0"],
    gates: [
      G("XOR", "p0", "A0", "B0"),
      G("XOR", "S0", "p0", "CIN"),
      G("AND", "g0", "A0", "B0"),
      G("AND", "h0", "p0", "CIN"),
      G("OR", "c1", "g0", "h0"),
      G("XOR", "p1", "A1", "B1"),
      G("XOR", "S1", "p1", "c1"),
      G("AND", "g1", "A1", "B1"),
      G("AND", "h1", "p1", "c1"),
      G("OR", "COUT", "g1", "h1"),
    ],
  },
  reference: (i) => {
    const t = at(i, "A1") * 2 + at(i, "A0") + at(i, "B1") * 2 + at(i, "B0") + at(i, "CIN");
    return { COUT: b(t >> 2), S1: b((t >> 1) & 1), S0: b(t & 1) };
  },
  describe: (i, o) => {
    const a = at(i, "A1") * 2 + at(i, "A0");
    const bb = at(i, "B1") * 2 + at(i, "B0");
    return `${a} + ${bb} + ${at(i, "CIN")} = ${a + bb + at(i, "CIN")}, written COUT S1 S0 = ${at(o, "COUT")}${at(o, "S1")}${at(o, "S0")}.`;
  },
};

export const CIRCUITS: Circuit[] = [mux2, mux4, decoder, encoder, halfAdder, fullAdder, fullSubtractor, adder2];
export const DEFAULT_CIRCUIT = "full-adder";

const mapped = new Map<string, Circuit>();

/** The same function rebuilt for another technology. Same inputs and outputs, same reference, different gates. */
export function techCircuit(base: Circuit, tech: TechId): Circuit {
  const key = `${base.id}@${tech}`;
  let c = mapped.get(key);
  if (!c) {
    const t = TECHS.find((x) => x.id === tech);
    c = { ...base, id: key, title: `${base.title} (${t?.short ?? tech})`, group: "Technology mapping", netlist: mapNetlist(base.netlist, tech) };
    mapped.set(key, c);
  }
  return c;
}

/** Accepts a plain id, or "id@tech" for a mapped version, for example "full-adder@nand". */
export function getCircuit(id: string): Circuit {
  const [baseId, tech] = id.split("@");
  const base = CIRCUITS.find((c) => c.id === baseId) ?? (CIRCUITS.find((c) => c.id === DEFAULT_CIRCUIT) as Circuit);
  return tech && isTech(tech) ? techCircuit(base, tech) : base;
}
