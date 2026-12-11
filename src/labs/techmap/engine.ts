import type { Engine } from "../../engine/types";
import { CIRCUITS, DEFAULT_CIRCUIT, getCircuit, techCircuit, type Circuit } from "../logic/circuits";
import { logicEngine, LOGIC_DEFAULT, type LogicConfig, type LogicState } from "../logic/engine";
import { evaluate, type Bit, type Netlist } from "../logic/netlist";
import { TECHS, isTech, metricsOf, type Metrics, type TechId } from "../logic/techmap";

export interface TechRow extends Metrics {
  tech: TechId;
  title: string;
  /** Exhaustive check against the original function. */
  equivalent: boolean;
}

export interface TechState extends LogicState {
  base: string;
  tech: TechId;
  compare: TechRow[];
}

/** Every input row of the original function against the mapped gates. Fault free. */
export function matchesOriginal(base: Circuit, nl: Netlist): boolean {
  const names = base.netlist.inputs;
  for (let v = 0; v < 1 << names.length; v++) {
    const inp = Object.fromEntries(names.map((n, k) => [n, ((v >> (names.length - 1 - k)) & 1) as Bit]));
    const got = evaluate(nl, inp);
    const want = base.reference(inp);
    if (base.netlist.outputs.some((o) => got[o] !== want[o])) return false;
  }
  return true;
}

export function compareTechs(baseId: string): TechRow[] {
  const base = CIRCUITS.find((c) => c.id === baseId) ?? (CIRCUITS.find((c) => c.id === DEFAULT_CIRCUIT) as Circuit);
  return TECHS.map((t) => {
    const nl = techCircuit(base, t.id).netlist;
    return { tech: t.id, title: t.title, ...metricsOf(nl), equivalent: matchesOriginal(base, nl) };
  });
}

export function splitId(id: string): { base: string; tech: TechId } {
  const t = id.split("@")[1];
  return { base: getCircuit(id).id.split("@")[0] as string, tech: t && isTech(t) ? t : "std" };
}

export const TECH_DEFAULT: LogicConfig = { ...LOGIC_DEFAULT, circuit: "full-adder@nand" };

/** The logic engine, run on a mapped circuit, plus the side by side numbers for every technology. */
export const techEngine: Engine<TechState, LogicConfig> = {
  ...logicEngine,
  id: "techmap",
  init(cfg) {
    const s = logicEngine.init(cfg);
    const { base, tech } = splitId(s.circuit);
    return { ...s, base, tech, compare: compareTechs(base) };
  },
  step(s) {
    const r = logicEngine.step(s);
    return { ...r, state: { ...r.state, base: s.base, tech: s.tech, compare: s.compare } };
  },
  inspect: (s) => logicEngine.inspect(s),
};
