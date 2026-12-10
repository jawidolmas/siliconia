import { useEffect, useMemo, useRef } from "react";
import type { SimEvent } from "../../engine/types";
import { getCircuit } from "./circuits";
import type { LogicState } from "./engine";
import { GateSymbol } from "./gates";
import { layoutNetlist, pinY, type LayoutNode } from "./layout";
import "./logic.css";

const WAVE_STEP = 0.22; // seconds of delay per logic level. Illustrative: no gate delays are modelled.

const pathOf = (pts: [number, number][]) => "M" + pts.map((p) => `${p[0]},${p[1]}`).join(" L");

/** Renders ONLY from engine state. Geometry comes from the netlist, never from hand-placed coordinates. */
export function LogicCanvas({ state, states }: { state: LogicState; events?: SimEvent[]; states?: LogicState[] }) {
  const circuit = useMemo(() => getCircuit(state.circuit), [state.circuit]);
  const layout = useMemo(() => layoutNetlist(circuit.netlist), [circuit]);
  const changed = useMemo(() => new Set(state.changed), [state.changed]);
  const val = (net: string) => state.nets[net] ?? 0;
  const stuckNode = state.stuck ? layout.nodes.find((n) => n.net === state.stuck?.net && (n.kind === "input" || n.kind === "gate")) : undefined;

  const label = `${circuit.title}. ` + [...circuit.netlist.inputs.map((n) => `${n} ${val(n)}`), ...circuit.netlist.outputs.map((n) => `${n} ${val(n)}`)].join(", ");

  return (
    <div className="lg-canvas">
      <div className="lg-scroll">
        <svg viewBox={`0 0 ${layout.width} ${layout.height}`} style={{ width: "100%", minWidth: Math.min(layout.width, 760) }} role="img" aria-label={label} className="canvas-svg lg-svg">
          {layout.wires.map((w) => (
            <path key={w.id} d={pathOf(w.points)} className={`lg-wire lg-v${val(w.net)}${state.stuck?.net === w.net ? " lg-stuck" : ""}`} />
          ))}
          {layout.junctions.map((j, i) => (
            <circle key={i} cx={j.x} cy={j.y} r={3.2} className={`lg-junction lg-v${val(j.net)}`} />
          ))}
          <g key={`wave-${state.cycle}`} aria-hidden="true">
            {layout.wires
              .filter((w) => changed.has(w.net))
              .map((w) => (
                <path key={w.id} d={pathOf(w.points)} pathLength={100} className={`lg-pulse lg-pulse-${val(w.net)}`} style={{ animationDelay: `${w.srcCol * WAVE_STEP}s` }} />
              ))}
          </g>
          <g key={`nodes-${state.cycle}`}>
            {layout.nodes.map((n) => (
              <NodeView key={n.id} n={n} state={state} changed={changed} />
            ))}
          </g>
          {layout.nodes
            .filter((n) => n.kind === "gate" || n.kind === "input")
            .map((n) => (
              <text key={`v-${n.id}`} x={n.x + n.w + 5} y={pinY(n, 0) - 5 + (n.kind === "gate" ? n.h / 2 - (pinY(n, 0) - n.y) : 0)} className="lg-pinval" aria-hidden="true">
                {val(n.net)}
              </text>
            ))}
          {stuckNode && state.stuck && (
            <text x={stuckNode.x} y={stuckNode.y + stuckNode.h + 13} className="lg-bad-text">
              fault: stuck at {state.stuck.value}
            </text>
          )}
        </svg>
      </div>
      <p className="lg-legend">
        <span className="lg-key lg-key1">1 = solid orange wire</span>
        <span className="lg-key lg-key0">0 = dashed blue wire</span>
        <span className="lg-note">Functional, zero-delay model. The moving wave shows signal order by logic depth, not real gate delays.</span>
      </p>
      <TruthTable state={state} states={states} circuit={circuit} />
    </div>
  );
}

function NodeView({ n, state, changed }: { n: LayoutNode; state: LogicState; changed: Set<string> }) {
  const v = state.nets[n.net] ?? 0;
  if (n.kind === "input") {
    return (
      <g transform={`translate(${n.x},${n.y})`}>
        <rect width={n.w} height={n.h} rx={6} className={`lg-in lg-v${v}`} />
        <text x={8} y={20} className="lg-name">{n.net}</text>
        <text x={n.w - 8} y={20} textAnchor="end" className="lg-val">{v}</text>
      </g>
    );
  }
  if (n.kind === "output") {
    const bad = state.mismatch.includes(n.net);
    return (
      <g transform={`translate(${n.x},${n.y})`}>
        <circle cx={14} cy={15} r={12} className={`lg-lamp lg-v${v}${v ? " lg-lamp-on" : ""}${bad ? " lg-lamp-bad" : ""}`} />
        <text x={14} y={19.5} textAnchor="middle" className="lg-lampval">{v}</text>
        <text x={32} y={19} className="lg-name">{n.net}</text>
        {bad && <text x={0} y={42} className="lg-bad-text">expected {state.expected[n.net]}</text>}
      </g>
    );
  }
  if (n.kind === "gate" && n.gate) {
    const flash = changed.has(n.net);
    return (
      <g transform={`translate(${n.x},${n.y})`} className={flash ? "lg-changed" : undefined} style={flash ? { animationDelay: `${n.col * WAVE_STEP - 0.1}s` } : undefined}>
        <GateSymbol type={n.gate.type} h={n.h} pins={n.pins} on={v === 1} />
        <text x={30} y={-7} textAnchor="middle" className="lg-gate-label">{n.net} · {n.gate.type}</text>
      </g>
    );
  }
  return null;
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
