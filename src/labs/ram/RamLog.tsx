import { useEffect, useRef } from "react";
import type { SimEvent } from "../../engine/types";
import type { RamState, RamTrace } from "./ramEngine";
import "./ram.css";

const hex = (n: number) => "0x" + n.toString(16).toUpperCase().padStart(2, "0");

export function result(t: RamTrace, kind: RamState["kind"]): string {
  if (t.corrupted) return `✕ read ${hex(t.read ?? 0)}, data had decayed`;
  if (t.op.kind === "W") return `stored ${hex(t.data ?? 0)}`;
  if (t.op.kind === "R") return `read ${hex(t.read ?? 0)}${t.restored ? ", row rewritten" : ""}`;
  if (t.op.kind === "REFRESH") return kind === "dram" ? "all ages reset" : "not needed";
  return "idle";
}

/** The dock under the RAM array: every operation, what it did, and any row that decayed in that cycle. */
export function RamLog({ state, states }: { state: RamState; events: SimEvent[]; states?: RamState[] }) {
  const current = useRef<HTMLTableRowElement>(null);
  useEffect(() => { current.current?.scrollIntoView?.({ block: "nearest" }); }, [state.next]);
  const done = new Map((states ?? [state]).flatMap((s) => (s.last ? [[s.cycle, s.last] as const] : [])));
  if (state.ops.length === 0) return <p className="empty">No operations to run.</p>;
  return (
    <table className="ram-log">
      <thead><tr><th>Cycle</th><th>Operation</th><th>Result</th></tr></thead>
      <tbody>
        {state.ops.map((op, i) => {
          const t = i < state.next ? done.get(i + 1) : undefined;
          const last = i === state.next - 1;
          return (
            <tr key={i} ref={last ? current : undefined} aria-current={last ? "step" : undefined}>
              <td>{i + 1}</td>
              <td>{op.text}</td>
              <td className={t && (t.corrupted || t.decayed.length) ? "bad" : undefined}>
                {t ? result(t, state.kind) : i === state.next ? "next" : ""}
                {t && t.decayed.length > 0 && ` · ✕ row ${t.decayed.join(", ")} decayed`}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
