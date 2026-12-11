import type { BaseState, Engine, SimEvent } from "../../engine/types";
import { gateEval, type Bit, type GateType } from "../logic/netlist";
import { normalise, partName, SHAPES, type Board, type Part } from "./model";

/** null = unknown: an input is open, or the value sits in a feedback loop. */
export type Value = Bit | null;
export const key = (part: number, out: number) => `${part}:${out}`;

export interface Goal { id: string; title: string; text: string; inputs: number; ref: (v: Bit[]) => Bit[] }
export const GOALS: Goal[] = [
  { id: "xor", title: "XOR from NAND", text: "Y1 = A xor B. Use only NAND gates.", inputs: 2, ref: ([a, b]) => [(a! ^ b!) as Bit] },
  { id: "half", title: "Half adder", text: "Y1 = sum, Y2 = carry of A + B.", inputs: 2, ref: ([a, b]) => [(a! ^ b!) as Bit, (a! & b!) as Bit] },
  { id: "full", title: "Full adder", text: "Y1 = sum, Y2 = carry of A + B + C.", inputs: 3, ref: ([a, b, c]) => [(a! ^ b! ^ c!) as Bit, ((a! + b! + c!) >> 1) as Bit] },
  { id: "mux", title: "2:1 MUX from gates", text: "Y1 = B when A is 0, C when A is 1. No MUX parts.", inputs: 3, ref: ([a, b, c]) => [a ? c! : b!] },
];
const allowed = (goal: string, p: Part) => p.kind === "IN" || p.kind === "OUT" || (goal === "xor" ? p.kind === "NAND" : goal !== "mux" || !p.kind.startsWith("MUX"));

function outputsOf(p: Part, v: Value[]): Value[] {
  if (p.kind.startsWith("MUX")) {
    const data = p.kind === "MUX2" ? 2 : 4;
    const sel = v.slice(data);
    if (sel.includes(null)) return [null];
    return [v[sel.reduce<number>((n, s) => n * 2 + s!, 0)] ?? null];
  }
  if (p.kind.startsWith("DEC")) {
    return SHAPES[p.kind].outputs.map((_, i) => {
      const bits = v.map((s, k) => (s === null ? null : s === ((i >> (v.length - 1 - k)) & 1)));
      return bits.includes(false) ? 0 : bits.includes(null) ? null : 1;
    });
  }
  // A 0 on AND, or a 1 on OR, decides the result even if the other pin is unknown.
  if ((p.kind === "AND" || p.kind === "NAND") && v.includes(0)) return [p.kind === "AND" ? 0 : 1];
  if ((p.kind === "OR" || p.kind === "NOR") && v.includes(1)) return [p.kind === "OR" ? 1 : 0];
  return [v.includes(null) ? null : gateEval(p.kind as GateType, v as Bit[])];
}

type Nets = Record<string, Value>;

const read = (b: Board, nets: Nets, p: Part, pin: number): Value => {
  const w = b.wires.find((q) => q.b === p.id && q.pin === pin);
  return w ? (nets[key(w.a, w.out)] ?? null) : null;
};

const sources = (b: Board, inputs: Bit[]): Nets => Object.fromEntries(b.parts.filter((p) => p.kind === "IN").map((p, i) => [key(p.id, 0), inputs[i] ?? 0]));

export const lampsOf = (b: Board, nets: Nets): Value[] => b.parts.filter((p) => p.kind === "OUT").map((p) => read(b, nets, p, 0));

/** One gate level: every part reads the values from before this tick, so a signal moves one gate at a time. */
export function tick(b: Board, nets: Nets): { nets: Nets; fresh: number[] } {
  const next = { ...nets };
  const fresh = new Set<number>();
  for (const p of b.parts) {
    if (p.kind === "IN" || p.kind === "OUT") continue;
    outputsOf(p, SHAPES[p.kind].inputs.map((_, i) => read(b, nets, p, i))).forEach((v, i) => {
      if (v !== null && next[key(p.id, i)] !== v) { next[key(p.id, i)] = v; fresh.add(p.id); }
    });
  }
  return { nets: next, fresh: [...fresh] };
}

/** Settled value on every output pin. Starts unknown and ticks until nothing changes. */
export function solve(b: Board, inputs: Bit[]): { nets: Nets; lamps: Value[] } {
  let r = tick(b, sources(b, inputs));
  while (r.fresh.length) r = tick(b, r.nets);
  return { nets: r.nets, lamps: lampsOf(b, r.nets) };
}

export interface BuilderState extends BaseState {
  board: Board;
  names: { in: string[]; out: string[] };
  inputs: Bit[];
  nets: Record<string, Value>;
  lamps: Value[];
  table: Value[][];
  start: number;
  verdict: string;
  /** Parts whose output appeared on this step (trace mode). */
  fresh: number[];
}

const bitsOf = (row: number, n: number) => Array.from({ length: n }, (_, i) => ((row >> (n - 1 - i)) & 1) as Bit);
const show = (v: Value) => (v === null ? "?" : String(v));

function judge(b: Board, nIn: number, table: Value[][]): string {
  const goal = GOALS.find((g) => g.id === b.goal);
  if (!goal) return "Free build";
  if (!b.parts.every((p) => allowed(goal.id, p))) return "Uses a part this goal forbids";
  const nOut = goal.ref(bitsOf(0, goal.inputs)).length;
  if (nIn !== goal.inputs || table[0]!.length !== nOut) return `Needs ${goal.inputs} switches and ${nOut} lamp(s)`;
  const wrong = table.filter((row, r) => goal.ref(bitsOf(r, nIn)).some((v, i) => row[i] !== v)).length;
  return wrong ? `${wrong} of ${table.length} rows wrong` : "Correct on every row";
}

export const builderEngine: Engine<BuilderState, Board> = {
  id: "builder",
  fidelity: "functional",
  init(raw) {
    const board = normalise(raw);
    const switches = board.parts.filter((p) => p.kind === "IN");
    const names = { in: switches.map((p) => partName(board, p)), out: board.parts.filter((p) => p.kind === "OUT").map((p) => partName(board, p)) };
    const inputs = switches.map((p) => (p.on ? 1 : 0) as Bit);
    const table = Array.from({ length: 1 << switches.length }, (_, r) => solve(board, bitsOf(r, switches.length)).lamps);
    const start = inputs.reduce<number>((n, v) => n * 2 + v, 0);
    const nets = sources(board, inputs);
    const now = board.trace ? { nets, lamps: lampsOf(board, nets) } : solve(board, inputs);
    return { cycle: 0, board, names, inputs, ...now, table, start, verdict: judge(board, switches.length, table), fresh: [] };
  },
  /** Trace mode: one step is one gate level. Otherwise one step is the next input row. */
  step(s) {
    if (s.board.trace) {
      const r = tick(s.board, s.nets);
      if (!r.fresh.length) return { state: s, events: [], halted: true };
      const cycle = s.cycle + 1;
      const events: SimEvent[] = r.fresh.map((id) => {
        const p = s.board.parts.find((q) => q.id === id)!;
        const ins = SHAPES[p.kind].inputs.map((_, i) => show(read(s.board, s.nets, p, i))).join(", ");
        const outs = SHAPES[p.kind].outputs.map((o, i) => `${o.label ? `${o.label}=` : ""}${show(r.nets[key(id, i)] ?? null)}`).join(" ");
        return { cycle, component: "gate", kind: "gate", detail: `${partName(s.board, p)}: input ${ins} gives ${outs}` };
      });
      return { state: { ...s, cycle, nets: r.nets, fresh: r.fresh, lamps: lampsOf(s.board, r.nets) }, events, halted: !tick(s.board, r.nets).fresh.length };
    }
    const total = s.table.length;
    if (s.cycle >= total - 1) return { state: s, events: [], halted: true };
    const cycle = s.cycle + 1;
    const inputs = bitsOf((s.start + cycle) % total, s.inputs.length);
    const next = { ...s, cycle, inputs, ...solve(s.board, inputs) };
    const text = (names: string[], v: Value[]) => names.map((n, i) => `${n}=${show(v[i] ?? null)}`).join(" ");
    const events: SimEvent[] = [{ cycle, component: "board", kind: "result", detail: `${text(s.names.in, inputs)} gives ${text(s.names.out, next.lamps) || "no lamps"}` }];
    return { state: next, events, halted: cycle >= total - 1 };
  },
  inspect(s) {
    return [
      ...s.names.in.map((name, i) => ({ group: "Switches", name, value: String(s.inputs[i]) })),
      ...s.names.out.map((name, i) => ({ group: "Lamps", name, value: show(s.lamps[i] ?? null) })),
      { group: "Board", name: "parts", value: String(s.board.parts.length) },
      { group: "Board", name: "wires", value: String(s.board.wires.length) },
      { group: "Check", name: "goal", value: s.verdict },
    ];
  },
};
