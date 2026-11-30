import { useState } from "react";
import { SAMPLE, type RamConfig, type RamKind } from "./ramEngine";

export function RamControls({ config, setConfig }: { config: RamConfig; setConfig: (c: RamConfig) => void }) {
  const [draft, setDraft] = useState(config.source);
  return (
    <div className="cpu-controls">
      <label className="grow">
        Operations: W address value, R address, REFRESH, NOP or NOP count (addresses 0 to 15, values 0 to 255)
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={8} spellCheck={false} />
      </label>
      <div className="config-row">
        <label>
          Memory type
          <select value={config.kind} onChange={(e) => setConfig({ source: draft, kind: e.target.value as RamKind })}>
            <option value="dram">DRAM (needs refresh)</option>
            <option value="sram">SRAM (no refresh)</option>
          </select>
        </label>
        <button className="primary" onClick={() => setConfig({ ...config, source: draft })}>Apply and reset</button>
        <button onClick={() => { setDraft(SAMPLE); setConfig({ ...config, source: SAMPLE }); }}>Load sample</button>
      </div>
    </div>
  );
}
