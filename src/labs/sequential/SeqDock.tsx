import { useMemo } from "react";
import type { SimEvent } from "../../engine/types";
import "../logic/logic.css";
import "./sequential.css";
import { getElement } from "./elements";
import { decodeStim, encodeStim, type SeqConfig, type SeqState } from "./engine";
import { Waveform } from "./Waveform";

/** The dock under the latches lab: the timing diagram. Input waves are drawn by clicking on it. */
export function SeqDock({ state, states, config, setConfig }: { state: SeqState; events?: SimEvent[]; states?: SeqState[]; config?: SeqConfig; setConfig?: (c: SeqConfig) => void }) {
  const element = useMemo(() => getElement(state.element), [state.element]);
  const toggle = config && setConfig ? (name: string, t: number) => {
    const waves = decodeStim(element.data, config.stim);
    const w = waves[name] ?? "";
    setConfig({ ...config, stim: encodeStim({ ...waves, [name]: w.slice(0, t) + (w[t] === "1" ? "0" : "1") + w.slice(t + 1) }) });
  } : undefined;
  return (
    <>
      <p className="lg-hint sq-hint">Click an input cell to flip it. The run restarts.</p>
      <Waveform element={element} state={state} states={states && states.length ? states : [state]} onToggle={toggle} />
    </>
  );
}
