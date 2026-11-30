import type { Runner } from "../engine/runner";
import type { BaseState } from "../engine/types";
import { useRunner } from "../engine/useRunner";

export function Timeline<S extends BaseState, C>({ runner }: { runner: Runner<S, C> }) {
  const s = useRunner(runner);
  const rows = s.history.map((f, i) => ({ f, i })).filter((r) => r.i > 0).slice(-30);
  return (
    <section className="panel" aria-label="Execution timeline">
      <h3>Execution timeline</h3>
      <input
        className="scrub" type="range" min={0} max={Math.max(0, s.length - 1)} value={s.index}
        onChange={(e) => runner.seek(Number(e.target.value))} aria-label="Scrub through cycles"
      />
      {rows.length === 0 && <p className="empty">Press Step or Play to run the first cycle.</p>}
      <ol className="events">
        {rows.map(({ f, i }) => (
          <li key={i} className={i === s.index ? "current" : ""}>
            <button className="link" onClick={() => runner.seek(i)}>Cycle {f.state.cycle}</button>
            <span>{f.events.map((e) => e.detail).join("; ")}</span>
            <button
              className={s.breakpoints.includes(f.state.cycle) ? "bp bp-on" : "bp"}
              onClick={() => runner.toggleBreakpoint(f.state.cycle)}
              aria-pressed={s.breakpoints.includes(f.state.cycle)}
              aria-label={`Breakpoint at cycle ${f.state.cycle}`}
            >{s.breakpoints.includes(f.state.cycle) ? "Break" : "Set break"}</button>
          </li>
        ))}
      </ol>
    </section>
  );
}
