import { useMemo } from "react";
import type { SimEvent } from "../../engine/types";
import { layoutGrid } from "../logic/gridLayout";
import { Schematic } from "../logic/Schematic";
import "../logic/logic.css";
import "./sequential.css";
import { getElement } from "./elements";
import type { SeqState } from "./engine";
import { Waveform } from "./Waveform";

const GATE_DELAY = 0.16; // seconds per simulated gate delay. Illustrative speed only.

/** Renders ONLY from engine state. Wires are routed from the netlist, so the picture cannot disagree with the simulation. */
export function SeqCanvas({ state, states }: { state: SeqState; events?: SimEvent[]; states?: SeqState[] }) {
  const element = useMemo(() => getElement(state.element), [state.element]);
  const layout = useMemo(() => layoutGrid(element.netlist, element.grid), [element]);
  const changed = useMemo(() => new Set(state.changed), [state.changed]);
  const unknown = useMemo(() => new Set(state.unknown), [state.unknown]);
  const delayOf = (net: string) => (state.rounds[net] ?? 0) * GATE_DELAY;
  const label = `${element.title}. ` + [...element.netlist.inputs, ...element.netlist.outputs].map((n) => `${n} ${unknown.has(n) ? "undefined" : (state.nets[n] ?? 0)}`).join(", ");
  const history = states && states.length ? states : [state];

  return (
    <div className="lg-canvas">
      <div className="lg-scroll">
        <Schematic layout={layout} nets={state.nets} changed={changed} waveKey={state.cycle} delayOf={delayOf} unknown={unknown} label={label} />
      </div>
      <p className="lg-legend">
        <span className="lg-key lg-key1">1 (HIGH) = thick orange wire</span>
        <span className="lg-key lg-key0">0 (OFF) = thin black wire</span>
        <span className="lg-key lg-keyx">? = dashed grey wire, the loop is racing</span>
        <span className="lg-note">Unit-delay gate model: every gate takes one step to react, and the wave follows that order. Real gate delays differ, and setup and hold times are not modelled, so change inputs away from clock edges.</span>
      </p>
      <Waveform element={element} state={state} states={history} />
    </div>
  );
}
