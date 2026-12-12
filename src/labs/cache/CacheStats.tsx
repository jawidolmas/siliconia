import { useEffect, useRef } from "react";
import type { SimEvent } from "../../engine/types";
import { cacheEngine, hex, type CacheState, type CacheTrace } from "./cacheEngine";
import "./cache.css";

/** The dock under the cache: totals, then every access with what it did. */
export function CacheStats({ state, states }: { state: CacheState; events: SimEvent[]; states?: CacheState[] }) {
  const current = useRef<HTMLTableRowElement>(null);
  useEffect(() => { current.current?.scrollIntoView?.({ block: "nearest" }); }, [state.next]);
  if (state.accesses.length === 0) return <p className="empty">No accesses to run.</p>;
  const done = new Map<number, CacheTrace>((states ?? [state]).flatMap((s) => (s.last ? [[s.cycle, s.last] as const] : [])));
  const total = state.hits + state.misses;
  const amat = cacheEngine.inspect(state).find((r) => r.name === "AMAT")?.value ?? "-";
  const c = state.cfg;
  return (
    <>
      <dl className="cache-totals">
        <div><dt>Hits</dt><dd>{state.hits}</dd></div>
        <div><dt>Misses</dt><dd>{state.misses}</dd></div>
        <div><dt>Hit rate</dt><dd>{total ? `${((state.hits / total) * 100).toFixed(1)}%` : "-"}</dd></div>
        <div><dt>AMAT</dt><dd>{amat}</dd></div>
        <div><dt>Compulsory</dt><dd>{state.compulsory}</dd></div>
        <div><dt>Conflict</dt><dd>{state.conflict}</dd></div>
        <div><dt>Capacity</dt><dd>{state.capacity}</dd></div>
      </dl>
      <table className="cache-log">
        <thead><tr><th>Cycle</th><th>Access</th><th>Tag</th><th>Set</th><th>Result</th></tr></thead>
        <tbody>
          {state.accesses.map((a, i) => {
            const t = i < state.next ? done.get(i + 1) : undefined;
            const last = i === state.next - 1;
            const outcome = state.outcomes[i];
            return (
              <tr key={i} ref={last ? current : undefined} aria-current={last ? "step" : undefined}>
                <td>{i + 1}</td>
                <td>{a.text}</td>
                <td>{t ? hex(t.tag) : ""}</td>
                <td>{t ? (c.sets === 1 ? "all" : t.index) : ""}</td>
                <td>{outcome ? `${outcome === "hit" ? "✓" : "✕"} ${outcome}${t?.evicted ? `, evicted tag ${hex(t.evicted.tag)}${t.evicted.dirty ? " (dirty)" : ""}` : ""}` : i === state.next ? "next" : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="note">Functional model: hits and misses, not real timing. AMAT uses your assumed hit time and miss penalty. V valid, D dirty.</p>
    </>
  );
}
