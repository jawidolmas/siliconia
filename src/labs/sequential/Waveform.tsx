import type { SeqState } from "./engine";
import type { Element } from "./elements";

const LABEL_W = 78;
const CELL = 38;
const ROW = 30;
const PAD = 22;

interface Row {
  net: string;
  label: string;
  kind: "in" | "out";
}

/** Timing diagram. Inputs are the stimulus for the whole run (future part faded). Everything else is what the engine settled to. */
export function Waveform({ element, state, states, onToggle }: { element: Element; state: SeqState; states: SeqState[]; onToggle?: (name: string, t: number) => void }) {
  const T = state.ticks;
  const inputs: Row[] = element.netlist.inputs.map((n) => ({ net: n, label: n, kind: "in" as const }));
  const clk = inputs.find((r) => r.net === "CLK");
  const rows: Row[] = [...(clk ? [clk] : []), ...inputs.filter((r) => r.net !== "CLK"), ...element.watch.map((w) => ({ net: w.net, label: w.label, kind: "out" as const }))];
  const width = LABEL_W + T * CELL + 12;
  const height = PAD + rows.length * ROW + 16;
  const xOf = (t: number) => LABEL_W + t * CELL;
  const y1 = (i: number) => PAD + i * ROW + 6;
  const y0 = (i: number) => PAD + i * ROW + ROW - 8;

  const valueAt = (r: Row, t: number): { v: number; x: boolean; known: boolean } => {
    if (r.kind === "in") return { v: state.stimulus[r.net]?.[t] === "1" ? 1 : 0, x: false, known: true };
    const s = states[t];
    return s ? { v: s.nets[r.net] ?? 0, x: s.unknown.includes(r.net), known: true } : { v: 0, x: false, known: false };
  };

  const edges: number[] = [];
  const cw = state.stimulus.CLK;
  if (cw) for (let t = 1; t < T; t++) if (cw[t] === "1" && cw[t - 1] === "0") edges.push(t);

  return (
    <div className="lg-scroll">
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", minWidth: Math.min(width, 640), maxWidth: width }} role="group" aria-label={`Timing diagram, tick ${state.cycle + 1} of ${T}`} className="canvas-svg lg-svg">
        {Array.from({ length: T + 1 }, (_, t) => (
          <line key={t} x1={xOf(t)} x2={xOf(t)} y1={PAD - 6} y2={height - 12} className={t % 2 === 0 ? "lg-grid" : "lg-grid lg-grid-minor"} />
        ))}
        {Array.from({ length: T }, (_, t) => (
          <text key={t} x={xOf(t) + CELL / 2} y={12} textAnchor="middle" className={`lg-tick${t === state.cycle ? " lg-tick-now" : ""}`}>{t}</text>
        ))}
        {edges.map((t) => (
          <g key={`e${t}`} aria-hidden="true">
            <line x1={xOf(t)} x2={xOf(t)} y1={PAD - 6} y2={height - 12} className="lg-edge" />
            <text x={xOf(t) + 3} y={height - 3} className="lg-edge-label">↑</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const cells = Array.from({ length: T }, (_, t) => ({ t, ...valueAt(r, t) })).filter((c) => c.known);
          return (
            <g key={r.net + r.kind}>
              <text x={LABEL_W - 8} y={y0(i) - 4} textAnchor="end" className="lg-name">{r.label}</text>
              {cells.map((c, k) => {
                const future = r.kind === "in" && c.t > state.cycle;
                const cls = `lg-seg ${c.x ? "lg-x" : `lg-v${c.v}`}${future ? " lg-future" : ""}`;
                const y = c.v ? y1(i) : y0(i);
                const prev = cells[k - 1];
                return (
                  <g key={c.t}>
                    {c.x ? (
                      <>
                        <rect x={xOf(c.t)} y={y1(i)} width={CELL} height={y0(i) - y1(i)} className="lg-xband" />
                        <text x={xOf(c.t) + CELL / 2} y={y0(i) - 5} textAnchor="middle" className="lg-xtext">?</text>
                      </>
                    ) : (
                      <>
                        {prev && prev.v !== c.v && !prev.x && <line x1={xOf(c.t)} x2={xOf(c.t)} y1={y1(i)} y2={y0(i)} className={cls} />}
                        <line x1={xOf(c.t)} x2={xOf(c.t + 1)} y1={y} y2={y} className={cls} />
                      </>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
        {onToggle && rows.map((r, i) => r.kind === "in" && element.data.includes(r.net) && Array.from({ length: T }, (_, t) => {
          const on = state.stimulus[r.net]?.[t] === "1";
          return (
            <rect key={`${r.net}-${t}`} x={xOf(t) + 1} y={PAD + i * ROW + 2} width={CELL - 2} height={ROW - 6} rx="3" className="sq-hit"
              role="switch" aria-checked={on} aria-label={`${r.net} at tick ${t}`} tabIndex={0}
              onClick={() => onToggle(r.net, t)}
              onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); onToggle(r.net, t); } }} />
          );
        }))}
        <rect x={xOf(state.cycle)} y={PAD - 6} width={CELL} height={height - PAD - 6} className="lg-now" aria-hidden="true" />
      </svg>
    </div>
  );
}
