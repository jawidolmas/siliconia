import type { SimEvent } from "../../engine/types";
import { buildDiagram } from "./diagram";
import { STAGES, type PipelineState, type StageView } from "./engine";
import "./pipeline.css";

const BOX_W = 138;
const GAP = 12;
const boxX = (i: number) => 10 + i * (BOX_W + GAP);
const FORWARD_KINDS = new Set(["forward", "stall", "flush", "mispredict", "predict"]);

function boxClass(v: StageView): string {
  if (v.kind === "inst") return "blk blk-on";
  return v.reason === "stall" ? "blk blk-stall" : v.reason === "flushed" ? "blk blk-flush" : "blk blk-bubble";
}

/** Draws the five stages and the diagram from engine state and recorded states only. */
export function PipelineCanvas({ state, events, states }: { state: PipelineState; events: SimEvent[]; states?: PipelineState[] }) {
  const stages = state.stages;
  const diagram = buildDiagram(states ?? [state]);
  const notes = events.filter((e) => FORWARD_KINDS.has(e.kind));
  // Forwarding arrows: the producer sits in MEM (from EX/MEM) or WB (from MEM/WB) while the consumer is in EX.
  const arrows = events.filter((e) => e.kind === "forward").map((e) => (e.detail.includes("EX/MEM") ? 3 : 4));
  return (
    <div className="pipe">
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <svg viewBox="0 0 760 150" role="img" aria-label="Five-stage pipeline: what each stage holds this cycle" className="canvas-svg wide">
        {arrows.map((from, i) => (
          <path key={i} className="wire wire-on" d={`M${boxX(from) + BOX_W / 2} 40C${boxX(from) + BOX_W / 2} 8 ${boxX(2) + BOX_W / 2} 8 ${boxX(2) + BOX_W / 2} 40`} />
        ))}
        {STAGES.map((name, i) => {
          const v = stages?.[i];
          return (
            <g key={name}>
              <rect x={boxX(i)} y="44" width={BOX_W} height="84" rx="4" className={v ? boxClass(v) : "blk blk-bubble"} />
              <text x={boxX(i) + BOX_W / 2} y="64" className="t-name" textAnchor="middle">{name}</text>
              <text x={boxX(i) + BOX_W / 2} y="92" className="t-small" textAnchor="middle">
                {v ? (v.kind === "inst" ? v.inst.text.slice(0, 18) : "bubble") : "-"}
              </text>
              <text x={boxX(i) + BOX_W / 2} y="112" className="t-small" textAnchor="middle">
                {v ? (v.kind === "inst" ? `PC ${v.inst.pc}` : v.reason.slice(0, 20)) : ""}
              </text>
            </g>
          );
        })}
      </svg>

      <ul className="pipe-notes" aria-label="Hazards this cycle">
        {notes.length === 0 ? <li className="quiet">{stages ? "No hazards this cycle." : "Step once to see the first cycle."}</li> : notes.map((e, i) => (
          <li key={i} className={`note-${e.kind}`}><strong>{e.kind}</strong> {e.detail}</li>
        ))}
      </ul>

      <div className="pipe-scroll">
        <table className="pipe-diagram" aria-label="Pipeline diagram, one row per instruction and one column per cycle">
          <thead>
            <tr>
              <th scope="col">Instruction</th>
              {Array.from({ length: Math.max(0, diagram.lastCycle - diagram.firstCycle + 1) }, (_, i) => (
                <th scope="col" key={i} className={diagram.firstCycle + i === state.cycle ? "now" : ""}>{diagram.firstCycle + i}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {diagram.rows.length === 0 && <tr><td className="quiet" colSpan={2}>The diagram fills in as you step.</td></tr>}
            {diagram.rows.map((r) => (
              <tr key={r.seq} className={r.squashed ? "squashed" : ""}>
                <th scope="row"><code>{r.text}</code>{r.squashed && <span className="tag"> squashed</span>}</th>
                {r.cells.map((c, i) => (
                  <td key={i} className={c ? `st st-${c.stage}${c.stalled ? " st-wait" : ""}` : ""} title={c?.stalled ? "Waiting: stays in this stage next cycle" : undefined}>
                    {c ? `${c.stage}${c.stalled ? "*" : ""}` : ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="pipe-legend">* means the instruction waits in that stage for another cycle. A squashed instruction was fetched on the wrong path and thrown away.</p>
    </div>
  );
}
