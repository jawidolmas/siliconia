import { useMemo, useState } from "react";
import { buildDiagram } from "./diagram";
import { DiagramTable } from "./DiagramTable";
import { compare, type RunSummary, type Setup } from "./compare";
import type { BranchPolicy, PipelineConfig } from "./engine";
import "./pipeline.css";

const BRANCH_LABEL: Record<BranchPolicy, string> = { stall: "stall until resolved", "not-taken": "predict not taken", "1-bit": "1-bit predictor", "2-bit": "2-bit predictor" };
const setupLabel = (s: Setup) => `${s.forwarding ? "forwarding" : "no forwarding"}, ${BRANCH_LABEL[s.branch]}`;
const DIAGRAM_CYCLES = 16;

function SetupPicker({ title, setup, onChange }: { title: string; setup: Setup; onChange?: (s: Setup) => void }) {
  return (
    <fieldset className="cmp-setup" disabled={!onChange}>
      <legend>{title}</legend>
      <label><input type="checkbox" checked={setup.forwarding} onChange={(e) => onChange?.({ ...setup, forwarding: e.target.checked })} /> Forwarding</label>
      <label>
        Branches
        <select value={setup.branch} onChange={(e) => onChange?.({ ...setup, branch: e.target.value as BranchPolicy })}>
          {(Object.keys(BRANCH_LABEL) as BranchPolicy[]).map((b) => <option key={b} value={b}>{BRANCH_LABEL[b]}</option>)}
        </select>
      </label>
    </fieldset>
  );
}

const fmt = (r: RunSummary, v: number | null, digits = 0) => (r.finishedBy === "error" || v === null ? "-" : v.toFixed(digits));

/** Runs the assembled program under two setups and puts the numbers and the first cycles side by side. */
export function PipelineCompare({ config }: { config: PipelineConfig }) {
  const [a, setA] = useState<Setup>({ forwarding: config.forwarding, branch: config.branch });
  const [b, setB] = useState<Setup>({ forwarding: false, branch: "stall" });
  const cmp = useMemo(() => compare(config.source, a, b), [config.source, a, b]);
  const rows: { name: string; get: (r: RunSummary) => string }[] = [
    { name: "Cycles", get: (r) => fmt(r, r.cycles) },
    { name: "Instructions retired", get: (r) => fmt(r, r.retired) },
    { name: "CPI (cycles per instruction)", get: (r) => fmt(r, r.cpi, 2) },
    { name: "Stall cycles", get: (r) => fmt(r, r.stalls) },
    { name: "Squashed instructions", get: (r) => fmt(r, r.flushed) },
    { name: "Branches / mispredicted", get: (r) => (r.finishedBy === "error" ? "-" : `${r.branches} / ${r.mispredicts}`) },
  ];
  const problem = [cmp.a, cmp.b].find((r) => r.finishedBy !== "program");
  const verdict = problem
    ? problem.finishedBy === "error" ? `Cannot compare: ${problem.error ?? "the program stopped with a fault"}` : "Cannot compare: one side did not finish within the cycle limit."
    : cmp.faster === "tie" ? "Same number of cycles on both sides."
    : `${cmp.faster === "a" ? "A" : "B"} finishes ${cmp.cyclesSaved} cycle${cmp.cyclesSaved === 1 ? "" : "s"} sooner.`;
  const window = (r: RunSummary) => buildDiagram(r.states.slice(0, DIAGRAM_CYCLES + 1), DIAGRAM_CYCLES, 12);

  return (
    <details className="cmp">
      <summary>Compare two configurations</summary>
      <p className="pipe-note">
        Runs the assembled program to the end on each side, with hazard detection on, so both sides must compute the same answer. Press Assemble and reset to compare an edited program.
      </p>
      <div className="config-row wrap">
        <SetupPicker title="A (the setup above)" setup={a} onChange={setA} />
        <SetupPicker title="B" setup={b} onChange={setB} />
        <button onClick={() => setA({ forwarding: config.forwarding, branch: config.branch })}>Copy A from the setup above</button>
      </div>
      <p className="cmp-verdict" role="status">{verdict}</p>
      <table className="cmp-table" aria-label="Comparison of the two setups">
        <thead>
          <tr><th scope="col">Measure</th><th scope="col">A: {setupLabel(a)}</th><th scope="col">B: {setupLabel(b)}</th></tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}><th scope="row">{row.name}</th><td>{row.get(cmp.a)}</td><td>{row.get(cmp.b)}</td></tr>
          ))}
          <tr><th scope="row">Same final registers and memory</th><td colSpan={2}>{problem ? "-" : cmp.sameResult ? "Yes" : "No"}</td></tr>
        </tbody>
      </table>
      {!problem && (
        <div className="cmp-diagrams">
          <div><h4>A, first {DIAGRAM_CYCLES} cycles</h4><DiagramTable diagram={window(cmp.a)} label="Pipeline diagram for setup A" /></div>
          <div><h4>B, first {DIAGRAM_CYCLES} cycles</h4><DiagramTable diagram={window(cmp.b)} label="Pipeline diagram for setup B" /></div>
        </div>
      )}
    </details>
  );
}
