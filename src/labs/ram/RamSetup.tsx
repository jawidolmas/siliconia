import { useId, useState } from "react";
import { Button } from "../../ui-kit/Button";
import { Help } from "../../ui-kit/Help";
import { SamplePicker } from "../../ui-kit/SamplePicker";
import { RETENTION, type RamConfig, type RamKind, type RamState } from "./ramEngine";
import { RAM_SAMPLES } from "./samples";

/** The left column of the RAM lab: the memory type and the operations to run. */
export function RamSetup({ config, setConfig, state }: { config: RamConfig; setConfig: (c: RamConfig) => void; state: RamState }) {
  const [draft, setDraft] = useState(config.source);
  const errorId = useId();
  return (
    <div>
      <label>
        <span>Memory type <Help topic="SRAM and DRAM">SRAM: each cell is a latch. It holds its value while powered, is fast, and is used for caches. DRAM: each cell is one transistor and one capacitor. It is denser and cheaper, is used for main memory, leaks, and must be refreshed. A DRAM read is destructive, so the row is rewritten. The retention of {RETENTION} cycles is a teaching scale, not a real timing.</Help></span>
        <select className="k-picker" value={config.kind} onChange={(e) => setConfig({ source: draft, kind: e.target.value as RamKind })}>
          <option value="dram">DRAM (needs refresh)</option>
          <option value="sram">SRAM (no refresh)</option>
        </select>
      </label>
      <label>
        <span>Operations <Help topic="operations">W address value, R address, REFRESH, NOP or NOP count. Addresses 0 to 15, values 0 to 255. Text after # is a comment.</Help></span>
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={12} spellCheck={false} aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? errorId : undefined} />
      </label>
      {state.error && <p className="ws-field-error" id={errorId} role="alert">{state.error}</p>}
      <div className="ws-actions">
        <Button onClick={() => setConfig({ ...config, source: draft })}>Apply and reset</Button>
      </div>
      <SamplePicker samples={RAM_SAMPLES} current={draft} onPick={(s) => { setDraft(s.source); setConfig({ ...config, ...s.patch, source: s.source }); }} />
    </div>
  );
}
