import type { GateType } from "./netlist";
import { NODE_W } from "./layout";

const BODY = 52;
const BUBBLE: ReadonlySet<GateType> = new Set<GateType>(["NOT", "NAND", "NOR", "XNOR"]);

function bodyPath(base: "AND" | "OR" | "NOT", h: number, width: number): string {
  if (base === "AND") return `M0,0 H${width - h / 2} A${h / 2},${h / 2} 0 0 1 ${width - h / 2},${h} H0 Z`;
  if (base === "NOT") return `M0,0 L${width},${h / 2} L0,${h} Z`;
  return `M0,0 C${width * 0.35},0 ${width * 0.75},${h * 0.15} ${width},${h / 2} C${width * 0.75},${h * 0.85} ${width * 0.35},${h} 0,${h} Q${h * 0.28},${h / 2} 0,0 Z`;
}

/** x where a horizontal input lead meets the concave back of an OR-style gate. */
function backCurveX(f: number, h: number): number {
  return 2 * f * (1 - f) * h * 0.28;
}

/** IEEE-style gate symbol drawn in a box of NODE_W wide and `h` tall. The caller positions it. */
export function GateSymbol({ type, h, pins, on, size }: { type: GateType; h: number; pins: number; on: boolean; size?: number }) {
  if (type === "LUT") {
    return (
      <g className={on ? "lg-gate lg-gate-on" : "lg-gate"}>
        <rect x={0} y={0} width={BODY} height={h} rx={4} className="lg-body" />
        <text x={BODY / 2} y={h / 2 + 4} textAnchor="middle" className="lg-lut-text">LUT{size ?? pins}</text>
        <line x1={BODY} x2={NODE_W} y1={h / 2} y2={h / 2} className="lg-lead" />
      </g>
    );
  }
  const base = type === "AND" || type === "NAND" ? "AND" : type === "NOT" ? "NOT" : "OR";
  const xor = type === "XOR" || type === "XNOR";
  const bubble = BUBBLE.has(type);
  const bodyEnd = type === "NOT" ? BODY - 4 : BODY;
  const shift = xor ? 6 : 0;
  const endX = bubble ? bodyEnd + 8 : bodyEnd;
  const leads: number[] = [];
  if (base === "OR") for (let i = 0; i < pins; i++) leads.push(backCurveX((i + 1) / (pins + 1), h) + shift);
  return (
    <g className={on ? "lg-gate lg-gate-on" : "lg-gate"}>
      {leads.map((x, i) => (
        <line key={i} x1={0} x2={x} y1={(h * (i + 1)) / (pins + 1)} y2={(h * (i + 1)) / (pins + 1)} className="lg-lead" />
      ))}
      <g transform={`translate(${shift},0)`}>
        <path d={bodyPath(base, h, bodyEnd - shift)} className="lg-body" />
      </g>
      {xor && <path d={`M0,0 Q${h * 0.28},${h / 2} 0,${h}`} className="lg-xor-arc" />}
      {bubble && <circle cx={bodyEnd + 4} cy={h / 2} r={4} className="lg-bubble" />}
      <line x1={endX} x2={NODE_W} y1={h / 2} y2={h / 2} className="lg-lead" />
    </g>
  );
}
