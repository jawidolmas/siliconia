import { useEffect, useMemo, useRef } from "react";
import type { SimEvent } from "../../engine/types";
import { getCircuit } from "./circuits";
import type { LogicState } from "./engine";
import { layoutNetlist } from "./layout";
import { Schematic } from "./Schematic";
import "./logic.css";

const WAVE_STEP = 0.22; // seconds of delay per logic level. Illustrative: no gate delays are modelled.
const delayOf = (_net: string, col: number) => col * WAVE_STEP;

/** Renders ONLY from engine state. Geometry comes from the netlist, never from hand-placed coordinates. */
export function LogicCanvas({ state, states }: { state: LogicState; events?: SimEvent[]; states?: LogicState[] }) {
  const circuit = useMemo(() => getCircuit(state.circuit), [state.circuit]);
  const layout = useMemo(() => layoutNetlist(circuit.netlist), [circuit]);
  const changed = useMemo(() => new Set(state.changed), [state.changed]);
  const val = (net: string) => state.nets[net] ?? 0;
  const label = `${circuit.title}. ` + [...circuit.netlist.inputs.map((n) => `${n} ${val(n)}`), ...circuit.netlist.outputs.map((n) => `${n} ${val(n)}`)].join(", ");

  return (
    <div className="lg-canvas">
      <div className="lg-scroll">
        <Schematic layout={layout} nets={state.nets} changed={changed} waveKey={state.cycle} delayOf={delayOf} stuck={state.stuck} mismatch={state.mismatch} expected={state.expected} label={label} />
      </div>
      <p className="lg-legend">
        <span className="lg-key lg-key1">1 (HIGH) = thick orange wire</span>
        <span className="lg-key lg-key0">0 (OFF) = thin black wire</span>
        <span className="lg-note">Functional, zero-delay model. The moving wave shows signal order by logic depth, not real gate delays.</span>
      </p>
      <TruthTable state={state} states={states} circuit={circuit} />
    </div>
  );
}

function TruthTable({ state, states, circuit }: { state: LogicState; states?: LogicState[]; circuit: ReturnType<typeof getCircuit> }) {
  const wrap = useRef<HTMLDivElement>(null);
  const ins = circuit.netlist.inputs;
  const outs = circuit.netlist.outputs;
  const seen = useMemo(() => new Set((states ?? [state]).map((s) => s.vector)), [states, state]);
  const anyBad = state.table.some((t, i) => t !== state.refTable[i]);
  const bit = (packed: number, k: number) => (packed >> (outs.length - 1 - k)) & 1;

  useEffect(() => {
    const box = wrap.current;
    const row = box?.querySelector<HTMLElement>('tr[aria-current="true"]');
    if (!box || !row) return;
    const top = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTop = top - box.clientHeight / 2;
  }, [state.vector]);

  return (
    <div className="lg-table-wrap" ref={wrap}>
      <table className="lg-table">
        <caption>Truth table{anyBad ? ": actual outputs, with the reference function beside them" : ""}. The arrow marks the current row, ticks mark rows already visited.</caption>
        <thead>
          <tr>
            <th scope="col"><span className="lg-sr">Status</span></th>
            {ins.map((n) => <th key={n} scope="col">{n}</th>)}
            {outs.map((n, k) => <th key={n} scope="col" className={k === 0 ? "lg-split" : undefined}>{n}</th>)}
            {anyBad && outs.map((n, k) => <th key={`e-${n}`} scope="col" className={k === 0 ? "lg-split" : undefined}>{n} exp.</th>)}
          </tr>
        </thead>
        <tbody>
          {state.table.map((packed, v) => {
            const exp = state.refTable[v] ?? 0;
            const bad = packed !== exp;
            return (
              <tr key={v} aria-current={v === state.vector ? "true" : undefined} className={`${v === state.vector ? "lg-cur" : ""}${bad ? " lg-badrow" : ""}`}>
                <td className="lg-mark">{v === state.vector ? "▶" : seen.has(v) ? "✓" : ""}</td>
                {ins.map((n, k) => <td key={n}>{(v >> (ins.length - 1 - k)) & 1}</td>)}
                {outs.map((n, k) => <td key={n} className={`lg-o${bit(packed, k)}${k === 0 ? " lg-split" : ""}`}>{bit(packed, k)}</td>)}
                {anyBad && outs.map((n, k) => <td key={`e-${n}`} className={k === 0 ? "lg-split" : undefined}>{bit(exp, k)}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
