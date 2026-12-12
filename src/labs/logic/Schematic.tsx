import type { Layout, LayoutNode } from "./layout";
import { outPinY, pinY } from "./layout";
import { GateSymbol } from "./gates";
import type { Bit, Stuck } from "./netlist";

/** Truth table of a LUT as hex, so a reader can check it by hand. */
export const hex = (v: number, pins: number) => "0x" + v.toString(16).toUpperCase().padStart(Math.max(1, (1 << pins) / 4), "0");

const pathOf = (pts: [number, number][]) => "M" + pts.map((p) => `${p[0]},${p[1]}`).join(" L");

export interface SchematicProps {
  layout: Layout;
  nets: Record<string, Bit>;
  /** Nets that changed this cycle. They get the travelling pulse. */
  changed: Set<string>;
  /** Restarts the animation. Pass the cycle number. */
  waveKey: number;
  /** Seconds before the pulse on `net` starts, given the column it leaves from. */
  delayOf: (net: string, col: number) => number;
  /** Nets in a race. Drawn as unknown. */
  unknown?: Set<string>;
  stuck?: Stuck | null;
  mismatch?: string[];
  expected?: Record<string, Bit>;
  label: string;
  /** Fill the workspace canvas, growing a small circuit to at most twice its drawn size. */
  fit?: boolean;
}

/** Draws any layout from engine values. Shared by the combinational and sequential labs. */
export function Schematic({ layout, nets, changed, waveKey, delayOf, unknown, stuck, mismatch = [], expected = {}, label, fit }: SchematicProps) {
  const val = (net: string): Bit => nets[net] ?? 0;
  const isX = (net: string) => !!unknown?.has(net);
  const cls = (net: string) => (isX(net) ? "lg-x" : `lg-v${val(net)}`);
  const show = (net: string) => (isX(net) ? "?" : String(val(net)));
  const stuckNode = stuck ? layout.nodes.find((n) => n.net === stuck.net && (n.kind === "input" || n.kind === "gate")) : undefined;

  return (
    <svg viewBox={`0 0 ${layout.width} ${layout.height}`} style={fit ? { maxWidth: layout.width * 2, maxHeight: layout.height * 2 } : { width: "100%", minWidth: Math.min(layout.width, 760) }} role="img" aria-label={label} className="canvas-svg lg-svg">
      {layout.wires.map((w) => (
        <path key={w.id} d={pathOf(w.points)} className={`lg-wire ${cls(w.net)}${stuck?.net === w.net ? " lg-stuck" : ""}`} />
      ))}
      {layout.junctions.map((j, i) => (
        <circle key={i} cx={j.x} cy={j.y} r={3.2} className={`lg-junction ${cls(j.net)}`} />
      ))}
      <g key={`wave-${waveKey}`} aria-hidden="true">
        {layout.wires
          .filter((w) => changed.has(w.net) && !isX(w.net))
          .map((w) => (
            <path key={w.id} d={pathOf(w.points)} pathLength={100} className={`lg-pulse lg-pulse-${val(w.net)}`} style={{ animationDelay: `${delayOf(w.net, w.srcCol)}s` }} />
          ))}
      </g>
      <g key={`nodes-${waveKey}`}>
        {layout.nodes.map((n) => (
          <NodeView key={n.id} n={n} nets={nets} changed={changed} unknown={unknown} mismatch={mismatch} expected={expected} delayOf={delayOf} />
        ))}
      </g>
      {layout.nodes
        .filter((n) => n.kind === "gate" || n.kind === "input")
        .map((n) => (
          <text key={`v-${n.id}`} x={n.x + n.w + 5} y={outPinY(n) - 5} className="lg-pinval" aria-hidden="true">
            {show(n.net)}
          </text>
        ))}
      {stuckNode && stuck && (
        <text x={stuckNode.x} y={stuckNode.y + stuckNode.h + 13} className="lg-bad-text">
          fault: stuck at {stuck.value}
        </text>
      )}
    </svg>
  );
}

interface NodeProps {
  n: LayoutNode;
  nets: Record<string, Bit>;
  changed: Set<string>;
  unknown?: Set<string>;
  mismatch: string[];
  expected: Record<string, Bit>;
  delayOf: (net: string, col: number) => number;
}

function NodeView({ n, nets, changed, unknown, mismatch, expected, delayOf }: NodeProps) {
  const v = nets[n.net] ?? 0;
  const x = !!unknown?.has(n.net);
  const c = x ? "lg-x" : `lg-v${v}`;
  const txt = x ? "?" : String(v);
  if (n.kind === "input") {
    return (
      <g transform={`translate(${n.x},${n.y})`}>
        <rect width={n.w} height={n.h} rx={6} className={`lg-in ${c}`} />
        <text x={8} y={20} className="lg-name">{n.net}</text>
        <text x={n.w - 8} y={20} textAnchor="end" className="lg-val">{txt}</text>
      </g>
    );
  }
  if (n.kind === "output") {
    const bad = mismatch.includes(n.net);
    return (
      <g transform={`translate(${n.x},${n.y})`}>
        <circle cx={14} cy={15} r={12} className={`lg-lamp ${c}${v && !x ? " lg-lamp-on" : ""}${bad ? " lg-lamp-bad" : ""}`} />
        <text x={14} y={19.5} textAnchor="middle" className="lg-lampval">{txt}</text>
        <text x={32} y={19} className="lg-name">{n.net}</text>
        {bad && <text x={0} y={42} className="lg-bad-text">expected {expected[n.net]}</text>}
      </g>
    );
  }
  if (n.kind === "gate" && n.gate) {
    const flash = changed.has(n.net);
    return (
      <g transform={`translate(${n.x},${n.y})`} className={flash ? "lg-changed" : undefined} style={flash ? { animationDelay: `${Math.max(0, delayOf(n.net, n.col) - 0.1)}s` } : undefined}>
        <GateSymbol type={n.gate.type} h={n.h} pins={n.pins} on={v === 1 && !x} size={n.gate.size} />
        <text x={30} y={-7} textAnchor="middle" className="lg-gate-label">{n.net} · {n.gate.type === "LUT" ? `LUT${n.gate.size ?? n.pins} ${hex(n.gate.lut ?? 0, n.pins)}` : n.gate.type} · <tspan className={`lg-gate-state${v === 1 && !x ? " lg-gate-state-on" : ""}`}>{x ? "?" : v === 1 ? "HIGH" : "OFF"}</tspan></text>
      </g>
    );
  }
  if (n.kind === "macro" && n.macro) {
    const m = n.macro;
    const flash = m.members.some((k) => changed.has(k));
    return (
      <g className={flash ? "lg-changed" : undefined} style={flash ? { animationDelay: `${Math.max(0, delayOf(m.members[0] ?? n.net, n.col) - 0.1)}s` } : undefined}>
        <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={8} className="lg-body lg-macro" />
        <text x={n.x + n.w / 2} y={n.y + n.h / 2 + 4} textAnchor="middle" className="lg-macro-title">{m.title}</text>
        {m.inPins.map((p, i) => (
          <text key={`i${p.net}`} x={n.x + 8} y={pinY(n, i) + 4} className="lg-pin-label">{p.label}</text>
        ))}
        {m.outPins.map((p, i) => (
          <g key={`o${p.net}`}>
            <text x={n.x + n.w - 8} y={outPinY(n, i) + 4} textAnchor="end" className="lg-pin-label">{p.label}</text>
            <text x={n.x + n.w + 5} y={outPinY(n, i) - 5} className="lg-pinval">{unknown?.has(p.net) ? "?" : String(nets[p.net] ?? 0)}</text>
          </g>
        ))}
      </g>
    );
  }
  return null;
}
