import { CpuCanvas } from "../../labs/cpu/CpuCanvas";
import { Panel } from "../../ui-kit";
import { cpuView } from "../cpu";
import { CODE_BASE } from "../memmap";
import type { DebugSession } from "../session";
import { hotPc, type Hover } from "../story";
import { hex } from "../view";

/** The instruction just run, on the CPU lab's datapath, beside the other instructions of the same C line. */
export function CpuPanel({ session, hover = null }: { session: DebugSession; hover?: Hover | null }) {
  const m = session.trace.machine, r = session.trace.records()[session.trace.position - 1];
  const view = r ? cpuView(r, m.regs) : null;
  const same = r && r.line !== null ? session.program.srcLines.flatMap((line, i) => (line === r.line ? [i] : [])) : [];
  return (
    <>
      <Panel title="CPU datapath">
        {!r ? <p>No instruction has run yet.</p>
          : !view ? <p className="dbg-fault">✕ {r.text}: faulted, so nothing was written.</p>
          : (
            <>
              <p><code>{r.text}</code>{r.line === null ? " (startup code)" : ` from line ${r.line}`}</p>
              <CpuCanvas state={view.state} direct={view.direct} />
              {view.note && <p>{view.note}</p>}
              <p>A single-cycle drawing of what the instruction did. It says nothing about timing.</p>
            </>
          )}
      </Panel>
      {same.length > 0 && (
        <Panel title={`Instructions for line ${r.line}`}>
          <ol className="dbg-src">
            {same.map((i) => {
              const on = CODE_BASE + i * 4 === r.pc;
              return (
                <li key={i} className={on ? "dbg-now" : undefined} aria-current={on ? "step" : undefined}>
                  <span aria-hidden="true">{on ? "▶" : ""}</span><span /><code className={hotPc(hover, CODE_BASE + i * 4) ? "dbg-hot" : undefined}>{hex(CODE_BASE + i * 4)}  {session.program.listing[i]}</code>
                </li>
              );
            })}
          </ol>
        </Panel>
      )}
    </>
  );
}
