import type { Diagram } from "./diagram";
import "./pipeline.css";

/** The cycle-by-cycle table. Draws a `Diagram` and nothing else. */
export function DiagramTable({ diagram, nowCycle, label = "Pipeline diagram, one row per instruction and one column per cycle" }: { diagram: Diagram; nowCycle?: number; label?: string }) {
  const cols = Math.max(0, diagram.lastCycle - diagram.firstCycle + 1);
  return (
    <div className="pipe-scroll">
      <table className="pipe-diagram" aria-label={label}>
        <thead>
          <tr>
            <th scope="col">Instruction</th>
            {Array.from({ length: cols }, (_, i) => (
              <th scope="col" key={i} className={diagram.firstCycle + i === nowCycle ? "now" : ""}>{diagram.firstCycle + i}</th>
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
  );
}
