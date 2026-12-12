import { useEffect, useRef } from "react";
import type { SimEvent } from "../../engine/types";
import { GOALS, type BuilderState } from "./engine";
import "../logic/logic.css";
import "./builder.css";

/** The truth table tab in the inspector: every input row with the lamps the board gives.
 *  Compact, so six switches (64 rows) and many lamps fit. The tab scrolls both ways and keeps its header in view. */
export function BuilderTable({ state }: { state: BuilderState; events?: SimEvent[]; states?: BuilderState[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const { in: ins, out: outs } = state.names;
  const now = state.inputs.join("");
  const goal = GOALS.find((g) => g.id === state.board.goal);
  const checked = !!goal && goal.inputs === ins.length && goal.ref(ins.map(() => 0)).length === outs.length;
  const wrongAt = (r: number, row: (number | null)[]) => checked && goal!.ref([...r.toString(2).padStart(ins.length, "0")].map((b) => (b === "1" ? 1 : 0))).some((v, i) => row[i] !== v);

  // Only the inspector tab scrolls, never the page.
  useEffect(() => {
    const own = wrap.current;
    const box = own?.closest<HTMLElement>(".k-tabpanel, .ws-dock-body") ?? own;
    const row = own?.querySelector<HTMLElement>('tr[aria-current="true"]');
    if (!box || !row) return;
    box.scrollTop = row.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - box.clientHeight / 2;
  }, [now, state.board]);

  if (ins.length === 0 || outs.length === 0) return <p className="empty">Add at least one switch and one lamp to see the truth table.</p>;
  return (
    <div className="bd-tt" ref={wrap}>
      <p className="lg-hint">{ins.length} {ins.length === 1 ? "switch" : "switches"}, {outs.length} {outs.length === 1 ? "lamp" : "lamps"}, {state.table.length} rows. ▶ marks the current row{checked ? ", ✕ a row that misses the goal" : ""}. ? is an open pin or a loop.</p>
      <table className="lg-table" aria-label="Truth table of the board">
        <thead>
          <tr>
            <th scope="col"><span className="lg-sr">Status</span></th>
            {ins.map((n) => <th key={n} scope="col">{n}</th>)}
            {outs.map((n, k) => <th key={n} scope="col" className={k === 0 ? "lg-split" : undefined}>{n}</th>)}
          </tr>
        </thead>
        <tbody>
          {state.table.map((row, r) => {
            const bits = r.toString(2).padStart(ins.length, "0");
            const cur = bits === now;
            const bad = wrongAt(r, row);
            return (
              <tr key={r} aria-current={cur ? "true" : undefined} className={`${cur ? "lg-cur" : ""}${bad ? " bd-badrow" : ""}`}>
                <td className="lg-mark">{bad ? "✕" : cur ? "▶" : ""}{bad && cur ? "▶" : ""}</td>
                {[...bits].map((b, i) => <td key={`i${i}`}>{b}</td>)}
                {row.map((v, i) => <td key={`o${i}`} className={`lg-o${v === 1 ? 1 : 0}${i === 0 ? " lg-split" : ""}`}>{v ?? "?"}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
