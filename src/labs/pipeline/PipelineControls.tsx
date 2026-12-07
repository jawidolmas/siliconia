import { useState } from "react";
import type { BranchPolicy, PipelineConfig } from "./engine";
import { PipelineCompare } from "./PipelineCompare";

export const PIPELINE_SAMPLE = `# One run with a data dependency, a load-use, and a loop branch
addi x1, x0, 4
sw   x1, 0(x0)
lw   x2, 0(x0)
add  x3, x2, x1
loop:
addi x1, x1, -1
bne  x1, x0, loop
sw   x3, 4(x0)
`;

export const PIPELINE_DEFAULT: PipelineConfig = { source: PIPELINE_SAMPLE, forwarding: true, branch: "not-taken", hazardDetection: true };

export function PipelineControls({ config, setConfig }: { config: PipelineConfig; setConfig: (c: PipelineConfig) => void }) {
  const [draft, setDraft] = useState(config.source);
  const update = (patch: Partial<PipelineConfig>) => setConfig({ ...config, source: draft, ...patch });
  return (
    <div className="cpu-controls">
      <label className="grow">
        Assembly program (same RV32I subset as the single-cycle CPU)
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={9} spellCheck={false} />
      </label>
      <div className="config-row wrap">
        <button className="primary" onClick={() => update({})}>Assemble and reset</button>
        <button onClick={() => { setDraft(PIPELINE_SAMPLE); setConfig({ ...config, source: PIPELINE_SAMPLE }); }}>Load sample</button>
        <label>
          <input type="checkbox" checked={config.forwarding} onChange={(e) => update({ forwarding: e.target.checked })} /> Forwarding
        </label>
        <label>
          Branches
          <select value={config.branch} onChange={(e) => update({ branch: e.target.value as BranchPolicy })}>
            <option value="stall">Stall until resolved</option>
            <option value="not-taken">Predict not taken</option>
            <option value="1-bit">1-bit predictor</option>
            <option value="2-bit">2-bit predictor</option>
          </select>
        </label>
        <label>
          <input type="checkbox" checked={config.hazardDetection} onChange={(e) => update({ hazardDetection: e.target.checked })} /> Hazard detection
        </label>
      </div>
      <p className="pipe-note">
        Model: branches and jumps resolve in EX, so a wrong guess squashes two instructions. A store that uses a loaded value waits for the load-use stall.
        Turn hazard detection off to see what a pipeline without interlocks computes.
      </p>
      <PipelineCompare config={config} />
    </div>
  );
}