import { useMemo } from "react";
import type { SimEvent } from "../../engine/types";
import { getCircuit } from "./circuits";
import type { LogicState } from "./engine";
import { layoutNetlist } from "./layout";
import { Schematic } from "./Schematic";
import "./logic.css";

const WAVE_STEP = 0.22; // seconds of delay per logic level. Illustrative: no gate delays are modelled.
const delayOf = (_net: string, col: number) => col * WAVE_STEP;

/** Renders ONLY from engine state. Geometry comes from the netlist, never from hand-placed coordinates.
 *  `inline` is for pages that stack it with other content; otherwise it fills the workspace canvas. */
export function LogicCanvas({ state, inline }: { state: LogicState; events?: SimEvent[]; inline?: boolean }) {
  const circuit = useMemo(() => getCircuit(state.circuit), [state.circuit]);
  const layout = useMemo(() => layoutNetlist(circuit.netlist), [circuit]);
  const changed = useMemo(() => new Set(state.changed), [state.changed]);
  const val = (net: string) => state.nets[net] ?? 0;
  const label = `${circuit.title}. ` + [...circuit.netlist.inputs.map((n) => `${n} ${val(n)}`), ...circuit.netlist.outputs.map((n) => `${n} ${val(n)}`)].join(", ");

  return <Schematic fit={!inline} layout={layout} nets={state.nets} changed={changed} waveKey={state.cycle} delayOf={delayOf} stuck={state.stuck} mismatch={state.mismatch} expected={state.expected} label={label} />;
}
