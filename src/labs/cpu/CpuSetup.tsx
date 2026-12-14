import { useId, useState } from "react";
import { Button } from "../../ui-kit/Button";
import { Help } from "../../ui-kit/Help";
import { SamplePicker } from "../../ui-kit/SamplePicker";
import type { CpuConfig, CpuState, FaultId } from "./engine";
import { CPU_SAMPLES } from "./samples";

const FAULTS: { id: FaultId; label: string }[] = [
  { id: "none", label: "None" },
  { id: "regwrite-stuck-low", label: "regWrite stuck at 0" },
  { id: "alusrc-stuck-low", label: "aluSrc stuck at 0" },
  { id: "memwrite-stuck-low", label: "memWrite stuck at 0" },
  { id: "memtoreg-stuck-low", label: "memToReg stuck at 0" },
  { id: "branch-inverted", label: "Branch condition inverted" },
  { id: "alu-sub-as-add", label: "ALU subtract acts as add" },
];

/** The left column of the CPU lab: the program, the sample programs, and the fault to inject. */
export function CpuSetup({ config, setConfig, state }: { config: CpuConfig; setConfig: (c: CpuConfig) => void; state: CpuState }) {
  const [draft, setDraft] = useState(config.source);
  const errorId = useId();
  return (
    <div>
      <label>
        <span>Program <Help topic="supported instructions">RV32I subset: add, sub, and, or, xor, sll, srl, sra, slt, sltu, their immediate forms, lw, sw, beq, bne, blt, bge, jal, lui, li, mv, nop, j.</Help></span>
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={14} spellCheck={false} aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? errorId : undefined} />
      </label>
      {state.error && <p className="ws-field-error" id={errorId} role="alert">{state.error}</p>}
      <div className="ws-actions">
        <Button onClick={() => setConfig({ ...config, source: draft })}>Assemble and reset</Button>
      </div>
      <SamplePicker samples={CPU_SAMPLES} current={draft} onPick={(s) => { setDraft(s.source); setConfig({ ...config, source: s.source }); }} />
      <label>
        Inject fault
        <select className="k-picker" value={config.fault} onChange={(e) => setConfig({ ...config, source: draft, fault: e.target.value as FaultId })}>
          {FAULTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
      </label>
    </div>
  );
}
