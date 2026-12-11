import type { BaseState, Engine, InspectorRow, SimEvent } from "../../engine/types";
import type { Bit } from "../logic/netlist";
import { DEFAULT_ELEMENT, getElement, type Element, type Sig } from "./elements";
import { settle } from "./settle";

export const SEQ_TICKS = 16;
export const CLOCK_HALVES = [1, 2, 3, 4];

export interface SeqConfig {
  element: string;
  /** Ticks the clock stays high, and low. Rising edges are at multiples of twice this value, offset by one half. */
  clockHalf: number;
  /** Encoded input waves, for example "S=0010000000000000|R=0000001000000000". Missing or bad waves read as all zeros. */
  stim: string;
}

export function encodeStim(waves: Record<string, string>): string {
  return Object.entries(waves).map(([k, v]) => `${k}=${v}`).join("|");
}

export function decodeStim(data: string[], stim: string): Record<string, string> {
  const raw: Record<string, string> = {};
  for (const part of stim.split("|")) {
    const [k, v] = part.split("=");
    if (k && v !== undefined) raw[k] = v;
  }
  const out: Record<string, string> = {};
  for (const name of data) {
    const v = (raw[name] ?? "").replace(/[^01]/g, "");
    out[name] = v.padEnd(SEQ_TICKS, "0").slice(0, SEQ_TICKS);
  }
  return out;
}

export function clockWave(half: number): string {
  const h = Math.max(1, Math.min(4, Math.floor(half) || 2));
  return Array.from({ length: SEQ_TICKS }, (_, t) => (Math.floor(t / h) % 2 === 1 ? "1" : "0")).join("");
}

export function defaultConfig(element: string): SeqConfig {
  const e = getElement(element);
  return { element: e.id, clockHalf: 2, stim: encodeStim(e.scenarios[0]?.stim ?? {}) };
}

export const SEQ_DEFAULT: SeqConfig = defaultConfig(DEFAULT_ELEMENT);

export interface SeqState extends BaseState {
  element: string;
  ticks: number;
  /** Every input wave for the whole run, including CLK. The timing diagram draws the future part faded. */
  stimulus: Record<string, string>;
  inputs: Sig;
  nets: Sig;
  /** Nets whose value differs from the previous tick. */
  changed: string[];
  /** Gate delays after the tick began at which each changed net settled. Drives the order of the wave. */
  rounds: Record<string, number>;
  /** Nets in a race. Their value is undefined. */
  unknown: string[];
  settleRounds: number;
  summary: string;
}

const bitAt = (wave: string | undefined, t: number): Bit => (wave?.[t] === "1" ? 1 : 0);
const inputsAt = (stimulus: Record<string, string>, t: number): Sig => Object.fromEntries(Object.entries(stimulus).map(([k, w]) => [k, bitAt(w, t)]));

function startNets(e: Element): Sig {
  const nets: Sig = {};
  for (const g of e.netlist.gates) nets[g.out] = e.powerOn[g.out] ?? 0;
  return nets;
}

export const seqEngine: Engine<SeqState, SeqConfig> = {
  id: "sequential",
  fidelity: "functional",
  init(cfg) {
    const e = getElement(cfg.element);
    const stimulus = decodeStim(e.data, cfg.stim);
    if (e.clocked) stimulus.CLK = clockWave(cfg.clockHalf);
    const inputs = inputsAt(stimulus, 0);
    const r = settle(e.netlist, startNets(e), inputs);
    return {
      cycle: 0,
      element: e.id,
      ticks: SEQ_TICKS,
      stimulus,
      inputs,
      nets: r.nets,
      changed: [],
      rounds: {},
      unknown: r.unknown,
      settleRounds: r.used,
      summary: e.describe({ prevIn: inputs, inp: inputs, prev: r.nets, nets: r.nets, unknown: r.unknown }),
    };
  },
  step(s) {
    if (s.cycle >= s.ticks - 1) return { state: s, events: [], halted: true };
    const e = getElement(s.element);
    const cycle = s.cycle + 1;
    const inputs = inputsAt(s.stimulus, cycle);
    const r = settle(e.netlist, s.nets, inputs);
    const changed = Object.keys(r.nets).filter((n) => r.nets[n] !== s.nets[n]);
    const events: SimEvent[] = [];
    for (const n of e.netlist.inputs) {
      if (inputs[n] !== s.inputs[n]) events.push({ cycle, component: `input.${n}`, kind: "input", detail: `${n} changes ${s.inputs[n]} to ${inputs[n]}`, before: s.inputs[n], after: inputs[n] });
    }
    for (const g of e.netlist.gates) {
      if (r.nets[g.out] === s.nets[g.out]) continue;
      events.push({ cycle, component: `gate.${g.out}`, kind: "gate", detail: `${g.out} ${s.nets[g.out]} to ${r.nets[g.out]} after ${r.rounds[g.out]} gate ${r.rounds[g.out] === 1 ? "delay" : "delays"}`, before: s.nets[g.out], after: r.nets[g.out] });
    }
    const summary = e.describe({ prevIn: s.inputs, inp: inputs, prev: s.nets, nets: r.nets, unknown: r.unknown });
    events.push({ cycle, component: "summary", kind: r.unknown.length ? "race" : "result", detail: summary });
    const state: SeqState = { ...s, cycle, inputs, nets: r.nets, changed, rounds: r.rounds, unknown: r.unknown, settleRounds: r.used, summary };
    return { state, events, halted: cycle >= s.ticks - 1 };
  },
  inspect(s): InspectorRow[] {
    const e = getElement(s.element);
    const rows: InspectorRow[] = [];
    for (const n of e.netlist.inputs) rows.push({ group: "Inputs", name: n, value: String(s.inputs[n]) });
    for (const o of e.netlist.outputs) rows.push({ group: "Outputs", name: o, value: s.unknown.includes(o) ? "undefined (race)" : String(s.nets[o]) });
    for (const w of e.watch) if (!e.netlist.outputs.includes(w.net)) rows.push({ group: "Inside", name: w.label, value: String(s.nets[w.net]) });
    rows.push({ group: "Timing", name: "tick", value: `${s.cycle + 1} of ${s.ticks}` });
    rows.push({ group: "Timing", name: "settled after", value: s.unknown.length ? "never (loop keeps flipping)" : `${s.settleRounds} gate ${s.settleRounds === 1 ? "delay" : "delays"}` });
    if (e.clocked) rows.push({ group: "Timing", name: "clock", value: s.inputs.CLK ? "high" : "low" });
    return rows;
  },
};
