import type { CpuState } from "./engine";
import { hex } from "./engine";

/** The dock under the datapath: the assembled program, with the next instruction and the last one run marked. */
export function CpuListing({ state }: { state: CpuState }) {
  const t = state.last;
  if (state.listing.length === 0) return <p className="empty">No program yet. Write one in Setup and press Assemble and reset.</p>;
  return (
    <ol className="listing" aria-label="Program">
      {state.listing.map((line, i) => (
        <li key={i} className={i * 4 === state.pc ? "next" : t && i * 4 === t.pc ? "ran" : ""}>
          <span className="addr">{hex(i * 4, 4)}</span>
          <code>{line}</code>
          <span>{i * 4 === state.pc ? <span className="tag">next</span> : t && i * 4 === t.pc ? <span className="tag">last run</span> : null}</span>
        </li>
      ))}
    </ol>
  );
}
