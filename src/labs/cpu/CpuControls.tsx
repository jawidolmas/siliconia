import { useState } from "react";
import { SAMPLE, type CpuConfig, type FaultId } from "./engine";

export function CpuControls({ config, setConfig }: { config: CpuConfig; setConfig: (c: CpuConfig) => void }) {
  const [draft, setDraft] = useState(config.source);
  return (
    <div className="cpu-controls">
      <label className="grow">
        Assembly program (RV32I subset: add, sub, and, or, xor, sll, srl, sra, slt, sltu, their immediate forms, lw, sw, beq, bne, blt, bge, jal, lui, li, mv, nop, j)
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={9} spellCheck={false} />
      </label>
      <div className="config-row">
        <button className="primary" onClick={() => setConfig({ ...config, source: draft })}>Assemble and reset</button>
        <button onClick={() => { setDraft(SAMPLE); setConfig({ ...config, source: SAMPLE }); }}>Load sample</button>
        <label>
          Inject fault
          <select value={config.fault} onChange={(e) => setConfig({ ...config, source: draft, fault: e.target.value as FaultId })}>
            <option value="none">None</option>
            <option value="regwrite-stuck-low">regWrite stuck at 0</option>
            <option value="alusrc-stuck-low">aluSrc stuck at 0</option>
            <option value="memwrite-stuck-low">memWrite stuck at 0</option>
            <option value="memtoreg-stuck-low">memToReg stuck at 0</option>
            <option value="branch-inverted">Branch condition inverted</option>
            <option value="alu-sub-as-add">ALU subtract acts as add</option>
          </select>
        </label>
      </div>
    </div>
  );
}