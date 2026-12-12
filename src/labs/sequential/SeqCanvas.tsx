import { useMemo } from "react";
import type { SimEvent } from "../../engine/types";
import { layoutGrid } from "../logic/gridLayout";
import { Schematic } from "../logic/Schematic";
import "../logic/logic.css";
import "./sequential.css";
import { getElement } from "./elements";
import type { SeqState } from "./engine";

const GATE_DELAY = 0.16; // seconds per simulated gate delay. Illustrative speed only.

/** Renders ONLY from engine state. Wires are routed from the netlist, so the picture cannot disagree with the simulation. */
export function SeqCanvas({ state }: { state: SeqState; events?: SimEvent[] }) {
  const element = useMemo(() => getElement(state.element), [state.element]);
  const layout = useMemo(() => layoutGrid(element.netlist, element.grid), [element]);
  const changed = useMemo(() => new Set(state.changed), [state.changed]);
  const unknown = useMemo(() => new Set(state.unknown), [state.unknown]);
  const delayOf = (net: string) => (state.rounds[net] ?? 0) * GATE_DELAY;
  const label = `${element.title}. ` + [...element.netlist.inputs, ...element.netlist.outputs].map((n) => `${n} ${unknown.has(n) ? "undefined" : (state.nets[n] ?? 0)}`).join(", ");

  return <Schematic fit layout={layout} nets={state.nets} changed={changed} waveKey={state.cycle} delayOf={delayOf} unknown={unknown} label={label} />;
}
