import { GateSymbol } from "../logic/gates";
import type { GateType } from "../logic/netlist";
import { SHAPES, type Kind } from "./model";

/** The drawn symbol for one part, in its own coordinates. */
export function PartSymbol({ kind, value }: { kind: Kind; value: number | null }) {
  const { w, h, inputs, outputs } = SHAPES[kind];
  if (kind === "IN") {
    return (
      <g>
        <rect width={w} height={h} rx={6} className={value ? "bd-switch on" : "bd-switch"} />
        <text x={w / 2} y={h / 2 + 5} textAnchor="middle" className="bd-value">{value ?? 0}</text>
      </g>
    );
  }
  if (kind === "OUT") {
    return (
      <g>
        <circle cx={w / 2} cy={h / 2} r={18} className={value ? "bd-lamp on" : "bd-lamp"} />
        <line x1={0} x2={2} y1={h / 2} y2={h / 2} className="lg-lead" />
        <text x={w / 2} y={h / 2 + 5} textAnchor="middle" className="bd-value">{value ?? "?"}</text>
      </g>
    );
  }
  if (kind.startsWith("MUX") || kind.startsWith("DEC")) {
    const isMux = kind.startsWith("MUX");
    return (
      <g className={isMux && value === 1 ? "lg-gate-on" : undefined}>
        <path d={isMux ? `M0,0 L${w},14 V${h - 14} L0,${h} Z` : `M0,0 H${w} V${h} H0 Z`} className="lg-body bd-block" />
        {/* The MUX bottom edge slopes, so a short stub joins each select pin to it. */}
        {isMux && inputs.filter((p) => p.bottom).map((p) => <line key={p.label} x1={p.x} x2={p.x} y1={h - (14 * p.x) / w} y2={h} className="lg-lead" />)}
        {inputs.map((p) => <text key={p.label} x={p.bottom ? p.x : 5} y={p.bottom ? h - 18 : p.y + 3} textAnchor={p.bottom ? "middle" : "start"} className="bd-pinname">{p.label}</text>)}
        {outputs.map((p) => <text key={p.label} x={w - 5} y={p.y + 3} textAnchor="end" className="bd-pinname">{p.label}</text>)}
      </g>
    );
  }
  return (
    <g>
      <GateSymbol type={kind as GateType} h={h} pins={inputs.length} on={value === 1} />
      <line x1={60} x2={w} y1={h / 2} y2={h / 2} className="lg-lead" />
    </g>
  );
}
