import { useId, useState } from "react";
import { Button } from "../../ui-kit/Button";
import { Help } from "../../ui-kit/Help";
import { SamplePicker } from "../../ui-kit/SamplePicker";
import type { BranchPolicy, PipelineConfig, PipelineState } from "./engine";
import { PIPELINE_SAMPLE, PIPELINE_SAMPLES } from "./samples";

export { PIPELINE_SAMPLE };

export const PIPELINE_DEFAULT: PipelineConfig = { source: PIPELINE_SAMPLE, forwarding: true, branch: "not-taken", hazardDetection: true };

/** The left column of the pipeline lab: the program, forwarding, branch handling and hazard detection. */
export function PipelineSetup({ config, setConfig, state }: { config: PipelineConfig; setConfig: (c: PipelineConfig) => void; state: PipelineState }) {
  const [draft, setDraft] = useState(config.source);
  const errorId = useId();
  const update = (patch: Partial<PipelineConfig>) => setConfig({ ...config, source: draft, ...patch });
  return (
    <div>
      <label>
        <span>Program <Help topic="the model">Same RV32I subset as the single-cycle CPU. Branches and jumps resolve in EX, so a wrong guess squashes two instructions. A store that uses a loaded value waits for the load-use stall. Turn hazard detection off to see what a pipeline without interlocks computes.</Help></span>
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={12} spellCheck={false} aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? errorId : undefined} />
      </label>
      {state.error && <p className="ws-field-error" id={errorId} role="alert">{state.error}</p>}
      <div className="ws-actions">
        <Button onClick={() => update({})}>Assemble and reset</Button>
      </div>
      <SamplePicker samples={PIPELINE_SAMPLES} current={draft} onPick={(s) => { setDraft(s.source); setConfig({ ...config, source: s.source }); }} />
      <label className="ws-check">
        <input type="checkbox" checked={config.forwarding} onChange={(e) => update({ forwarding: e.target.checked })} /> Forwarding
      </label>
      <label className="ws-check">
        <input type="checkbox" checked={config.hazardDetection} onChange={(e) => update({ hazardDetection: e.target.checked })} /> Hazard detection
      </label>
      <label>
        Branches
        <select className="k-picker" value={config.branch} onChange={(e) => update({ branch: e.target.value as BranchPolicy })}>
          <option value="stall">Stall until resolved</option>
          <option value="not-taken">Predict not taken</option>
          <option value="1-bit">1-bit predictor</option>
          <option value="2-bit">2-bit predictor</option>
        </select>
      </label>
    </div>
  );
}
