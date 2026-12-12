import type { Runner } from "../../engine/runner";
import type { BaseState, InspectorRow, SimEvent } from "../../engine/types";
import { useRunner } from "../../engine/useRunner";

/** The State tab: every value the engine reports, in groups. */
export function StateView({ rows }: { rows: InspectorRow[] }) {
  const groups = [...new Set(rows.map((r) => r.group))];
  return (
    <>
      {groups.map((g) => (
        <dl key={g}>
          <dt>{g}</dt>
          {rows.filter((r) => r.group === g).map((r) => (
            <div className="row" key={r.name}>
              <dd className="k">{r.name}</dd>
              <dd className="v">{r.value}</dd>
            </div>
          ))}
        </dl>
      ))}
    </>
  );
}

/** The Events tab: one line per cycle, a scrubber, and breakpoints. */
export function EventsView<S extends BaseState, C>({ runner }: { runner: Runner<S, C> }) {
  const s = useRunner(runner);
  const rows = s.history.map((f, i) => ({ f, i })).filter((r) => r.i > 0).slice(-30);
  return (
    <>
      <input className="scrub" type="range" min={0} max={Math.max(0, s.length - 1)} value={s.index} onChange={(e) => runner.seek(Number(e.target.value))} aria-label="Scrub through cycles" />
      {rows.length === 0 && <p className="empty">Press Step or Play to run the first cycle.</p>}
      <ol className="events">
        {rows.map(({ f, i }) => {
          const on = s.breakpoints.includes(f.state.cycle);
          return (
            <li key={i} className={i === s.index ? "current" : ""}>
              <button type="button" className="link" onClick={() => runner.seek(i)}>Cycle {f.state.cycle}</button>
              <span>{f.events.map((e) => e.detail).join("; ")}</span>
              <button type="button" className={on ? "bp bp-on" : "bp"} onClick={() => runner.toggleBreakpoint(f.state.cycle)} aria-pressed={on} aria-label={`Breakpoint at cycle ${f.state.cycle}`}>{on ? "Break" : "Set break"}</button>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** The Explain tab: what the current cycle did, part by part. */
export function ExplainView({ events }: { events: SimEvent[] }) {
  if (events.length === 0) return <p className="empty">Nothing has run yet. Step once to see the first cycle explained.</p>;
  return (
    <ul className="ws-explain">
      {events.map((e, i) => <li key={i}><strong>{e.component}</strong> {e.kind}: {e.detail}</li>)}
    </ul>
  );
}

/** The one line under the canvas. */
export const eventLine = (events: SimEvent[]): string =>
  events.length ? events.map((e) => e.detail).join(". ") : "Nothing has run yet. Press Step to run the first cycle.";
