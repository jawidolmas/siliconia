import { useEffect, useMemo, useRef } from "react";
import type { SimEvent } from "../../engine/types";
import { getCircuit } from "./circuits";
import type { LogicState } from "./engine";
import "./logic.css";

/** Every input row with the actual outputs. Follows the current row inside its own scroll area, or inside the dock. */
export function TruthTable({ state, states }: { state: LogicState; events?: SimEvent[]; states?: LogicState[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const circuit = useMemo(() => getCircuit(state.circuit), [state.circuit]);
  const ins = circuit.netlist.inputs;
  const outs = circuit.netlist.outputs;
  const seen = useMemo(() => new Set((states ?? [state]).map((s) => s.vector)), [states, state]);
  const anyBad = state.table.some((t, i) => t !== state.refTable[i]);
  const bit = (packed: number, k: number) => (packed >> (outs.length - 1 - k)) & 1;

  // Only the table's own scroll area moves, never the page.
  useEffect(() => {
    const own = wrap.current;
    const box = own?.closest<HTMLElement>(".ws-dock-body") ?? own;
    const row = own?.querySelector<HTMLElement>('tr[aria-current="true"]');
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
