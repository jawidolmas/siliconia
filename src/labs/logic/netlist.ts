/** Gate-level netlists: the single source of truth for every combinational circuit in the logic lab. */

export type Bit = 0 | 1;
export type GateType = "AND" | "OR" | "NOT" | "XOR" | "NAND" | "NOR" | "XNOR" | "LUT";

export interface Gate {
  type: GateType;
  /** Name of the net this gate drives. Also the gate's id. */
  out: string;
  in: string[];
  /** LUT only: output for each input row. Bit i is the output when the inputs, read with input 0 as the most significant bit, equal i. */
  lut?: number;
  /** LUT only: how many inputs the physical cell has. A cell can use fewer. Defaults to the number of inputs used. */
  size?: number;
}

export interface Netlist {
  inputs: string[];
  outputs: string[];
  /** Must be listed in dependency order: a gate may only read nets that are already driven above it. */
  gates: Gate[];
}

/** A wire forced to a fixed value, to practise diagnosing faults. */
export interface Stuck {
  net: string;
  value: Bit;
}

export const GATE_ARITY: Record<GateType, [number, number]> = {
  NOT: [1, 1],
  AND: [2, 4],
  OR: [2, 4],
  NAND: [2, 4],
  NOR: [2, 4],
  XOR: [2, 2],
  XNOR: [2, 2],
  LUT: [1, 4],
};

export function gateEval(type: GateType, ins: Bit[], lut = 0): Bit {
  const ones = ins.reduce<number>((a, b) => a + b, 0);
  switch (type) {
    case "NOT":
      return ins[0] === 1 ? 0 : 1;
    case "AND":
      return ones === ins.length ? 1 : 0;
    case "OR":
      return ones > 0 ? 1 : 0;
    case "NAND":
      return ones === ins.length ? 0 : 1;
    case "NOR":
      return ones > 0 ? 0 : 1;
    case "XOR":
      return (ones & 1) as Bit;
    case "XNOR":
      return ((ones & 1) ^ 1) as Bit;
    case "LUT": {
      const row = ins.reduce<number>((a, b) => (a << 1) | b, 0);
      return ((lut >> row) & 1) as Bit;
    }
  }
}

/** Throws when a netlist is malformed. Run by the tests for every circuit in the library. */
export function validateNetlist(nl: Netlist): void {
  const defined = new Set<string>();
  for (const i of nl.inputs) {
    if (defined.has(i)) throw new Error(`duplicate input ${i}`);
    defined.add(i);
  }
  for (const g of nl.gates) {
    const [lo, hi] = GATE_ARITY[g.type];
    if (g.in.length < lo || g.in.length > hi) throw new Error(`${g.type} ${g.out} has ${g.in.length} inputs, allowed ${lo}-${hi}`);
    if (g.type === "LUT" && (g.lut === undefined || g.lut < 0 || g.lut >= 2 ** (1 << g.in.length) || (g.size !== undefined && g.size < g.in.length))) throw new Error(`LUT ${g.out} has no valid truth table`);
    for (const n of g.in) if (!defined.has(n)) throw new Error(`gate ${g.out} reads ${n} before it is driven`);
    if (defined.has(g.out)) throw new Error(`net ${g.out} is driven twice`);
    defined.add(g.out);
  }
  if (nl.outputs.length === 0) throw new Error("circuit has no outputs");
  for (const o of nl.outputs) if (!defined.has(o)) throw new Error(`output ${o} is never driven`);
}

/** Logic depth of every net. Inputs are 0, a gate is one more than its deepest input. */
export function levels(nl: Netlist): Record<string, number> {
  const lv: Record<string, number> = {};
  for (const i of nl.inputs) lv[i] = 0;
  for (const g of nl.gates) lv[g.out] = 1 + Math.max(...g.in.map((n) => lv[n] ?? 0));
  return lv;
}

/** Nets a stuck-at fault can be placed on: every input and every gate output. */
export function faultableNets(nl: Netlist): string[] {
  return [...nl.inputs, ...nl.gates.map((g) => g.out)];
}

export function evaluate(nl: Netlist, inputs: Record<string, Bit>, stuck: Stuck | null = null): Record<string, Bit> {
  const nets: Record<string, Bit> = {};
  const force = (net: string, v: Bit): Bit => (stuck && stuck.net === net ? stuck.value : v);
  for (const i of nl.inputs) nets[i] = force(i, inputs[i] ?? 0);
  for (const g of nl.gates) nets[g.out] = force(g.out, gateEval(g.type, g.in.map((n) => nets[n] ?? 0), g.lut));
  return nets;
}
