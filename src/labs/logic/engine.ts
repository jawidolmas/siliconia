import type { BaseState, Engine, InspectorRow, SimEvent } from "../../engine/types";
import { getCircuit, DEFAULT_CIRCUIT, type Circuit, type Signals } from "./circuits";
import { evaluate, faultableNets, levels, type Bit, type Stuck } from "./netlist";

export type SweepOrder = "gray" | "binary";

export interface LogicConfig {
  circuit: string;
  order: SweepOrder;
  /** Input row to start from. Input 0 in the circuit's input list is the most significant bit. */
  start: number;
  /** Net to force, or "none". */
  stuckNet: string;
  stuckValue: number;
}

export const LOGIC_DEFAULT: LogicConfig = { circuit: DEFAULT_CIRCUIT, order: "gray", start: 0, stuckNet: "none", stuckValue: 0 };

export interface LogicState extends BaseState {
  circuit: string;
  order: SweepOrder;
  startIndex: number;
  total: number;
  /** Current input row as a number. Input 0 is the most significant bit. */
  vector: number;
  inputs: Signals;
  nets: Signals;
  outputs: Signals;
  expected: Signals;
  /** Nets whose value differs from the previous cycle. The canvas animates exactly these. */
  changed: string[];
  /** Outputs that differ from the reference function. */
  mismatch: string[];
  /** Actual outputs for every input row, packed with output 0 as the most significant bit. */
  table: number[];
  refTable: number[];
  stuck: Stuck | null;
  summary: string;
}

const grayOf = (i: number) => i ^ (i >> 1);
const indexOfGray = (g: number) => {
  let i = g;
  for (let s = g >> 1; s; s >>= 1) i ^= s;
  return i;
};
const vectorAt = (order: SweepOrder, idx: number) => (order === "gray" ? grayOf(idx) : idx);
const indexOfVector = (order: SweepOrder, v: number) => (order === "gray" ? indexOfGray(v) : v);

const inputsOf = (names: string[], vector: number): Signals => {
  const out: Signals = {};
  names.forEach((n, k) => {
    out[n] = ((vector >> (names.length - 1 - k)) & 1) as Bit;
  });
  return out;
};
const pack = (names: string[], s: Signals) => names.reduce((v, n) => (v << 1) | (s[n] ?? 0), 0);

function stuckOf(c: Circuit, cfg: { stuckNet: string; stuckValue: number }): Stuck | null {
  if (cfg.stuckNet === "none" || !faultableNets(c.netlist).includes(cfg.stuckNet)) return null;
  return { net: cfg.stuckNet, value: cfg.stuckValue ? 1 : 0 };
}

function solve(c: Circuit, vector: number, stuck: Stuck | null) {
  const inputs = inputsOf(c.netlist.inputs, vector);
  const nets = evaluate(c.netlist, inputs, stuck);
  const outputs: Signals = {};
  for (const o of c.netlist.outputs) outputs[o] = nets[o] ?? 0;
  const expected = c.reference(inputs);
  const mismatch = c.netlist.outputs.filter((o) => outputs[o] !== expected[o]);
  return { inputs, nets, outputs, expected, mismatch };
}

export const logicEngine: Engine<LogicState, LogicConfig> = {
  id: "logic",
  fidelity: "functional",
  init(cfg) {
    const c = getCircuit(cfg.circuit);
    const order: SweepOrder = cfg.order === "binary" ? "binary" : "gray";
    const total = 1 << c.netlist.inputs.length;
    const vector = Math.max(0, Math.floor(cfg.start)) & (total - 1);
    const stuck = stuckOf(c, cfg);
    const table: number[] = [];
    const refTable: number[] = [];
    for (let v = 0; v < total; v++) {
      const r = solve(c, v, stuck);
      table.push(pack(c.netlist.outputs, r.outputs));
      refTable.push(pack(c.netlist.outputs, r.expected));
    }
    const now = solve(c, vector, stuck);
    return {
      cycle: 0,
      circuit: c.id,
      order,
      startIndex: indexOfVector(order, vector),
      total,
      vector,
      ...now,
      changed: [],
      table,
      refTable,
      stuck,
      summary: c.describe(now.inputs, now.outputs),
    };
  },
  step(s) {
    if (s.cycle >= s.total - 1) return { state: s, events: [], halted: true };
    const c = getCircuit(s.circuit);
    const cycle = s.cycle + 1;
    const vector = vectorAt(s.order, (s.startIndex + cycle) % s.total);
    const now = solve(c, vector, s.stuck);
    const changed = Object.keys(now.nets).filter((n) => now.nets[n] !== s.nets[n]);
    const events: SimEvent[] = [];
    for (const n of c.netlist.inputs) {
      if (now.nets[n] !== s.nets[n]) events.push({ cycle, component: `input.${n}`, kind: "input", detail: `${n} changes ${s.nets[n]} to ${now.nets[n]}`, before: s.nets[n], after: now.nets[n] });
    }
    for (const g of c.netlist.gates) {
      if (now.nets[g.out] === s.nets[g.out]) continue;
      const args = g.in.map((n) => `${n}=${now.nets[n]}`).join(", ");
      const forced = s.stuck && s.stuck.net === g.out ? " (forced by the fault)" : "";
      events.push({ cycle, component: `gate.${g.out}`, kind: "gate", detail: `${g.out} = ${g.type === "LUT" ? `LUT${g.size ?? g.in.length}` : g.type}(${args}) gives ${now.nets[g.out]}${forced}`, before: s.nets[g.out], after: now.nets[g.out] });
    }
    const summary = c.describe(now.inputs, now.outputs);
    events.push({ cycle, component: "outputs", kind: now.mismatch.length ? "mismatch" : "result", detail: now.mismatch.length ? `${summary} The reference function expects ${now.mismatch.map((o) => `${o} = ${now.expected[o]}`).join(", ")}` : summary });
    return { state: { ...s, cycle, vector, ...now, changed, summary }, events, halted: cycle >= s.total - 1 };
  },
  inspect(s): InspectorRow[] {
    const c = getCircuit(s.circuit);
    const rows: InspectorRow[] = [];
    for (const n of c.netlist.inputs) rows.push({ group: "Inputs", name: n, value: String(s.inputs[n]) });
    for (const n of c.netlist.outputs) rows.push({ group: "Outputs", name: n, value: s.mismatch.includes(n) ? `${s.outputs[n]} (expected ${s.expected[n]})` : String(s.outputs[n]) });
    rows.push({ group: "Sweep", name: "input row", value: `${s.vector.toString(2).padStart(c.netlist.inputs.length, "0")} (${s.cycle + 1} of ${s.total} visited)` });
    rows.push({ group: "Sweep", name: "order", value: s.order === "gray" ? "Gray code" : "Binary count" });
    rows.push({ group: "Circuit", name: "gates", value: String(c.netlist.gates.length) });
    rows.push({ group: "Circuit", name: "logic depth", value: String(Math.max(...Object.values(levels(c.netlist)))) });
    rows.push({ group: "Fault", name: "stuck-at", value: s.stuck ? `${s.stuck.net} stuck at ${s.stuck.value}` : "none" });
    return rows;
  },
};
