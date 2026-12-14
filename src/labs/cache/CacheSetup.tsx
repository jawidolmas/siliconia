import { useId, useState } from "react";
import { Button } from "../../ui-kit/Button";
import { Help } from "../../ui-kit/Help";
import { SamplePicker } from "../../ui-kit/SamplePicker";
import type { CacheConfig, CacheState } from "./cacheEngine";
import { CACHE_SAMPLES } from "./samples";

type Choice = "size" | "block" | "ways" | "policy" | "write" | "allocate";

/** The left column of the cache lab: the access trace, geometry, policies and the timing assumptions. */
export function CacheSetup({ config, setConfig, state }: { config: CacheConfig; setConfig: (c: CacheConfig) => void; state: CacheState }) {
  const [draft, setDraft] = useState(config.source);
  const errorId = useId();
  const update = (patch: Partial<CacheConfig>) => setConfig({ ...config, source: draft, ...patch });
  const select = (label: string, key: Choice, options: [string | number, string][]) => (
    <label>
      {label}
      <select className="k-picker" value={String(config[key])} onChange={(e) => update({ [key]: typeof config[key] === "number" ? Number(e.target.value) : e.target.value } as Partial<CacheConfig>)}>
        {options.map(([v, t]) => <option key={v} value={String(v)}>{t}</option>)}
      </select>
    </label>
  );
  const cycles = (label: string, key: "hitTime" | "missPenalty", max: number) => (
    <label>
      {label}
      <input className="k-picker" type="number" min={1} max={max} value={config[key]} onChange={(e) => update({ [key]: Math.min(max, Math.max(1, Number(e.target.value) || 1)) })} />
    </label>
  );
  return (
    <div>
      <label>
        <span>Memory accesses <Help topic="accesses">R address, W address, or just an address. Add x4 to repeat. Addresses are 16 bits (0x0000 to 0xFFFF). Text after # is a comment.</Help></span>
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={9} spellCheck={false} aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? errorId : undefined} />
      </label>
      {state.error && <p className="ws-field-error" id={errorId} role="alert">{state.error}</p>}
      <div className="ws-actions">
        <Button onClick={() => update({})}>Apply and reset</Button>
      </div>
      <SamplePicker samples={CACHE_SAMPLES} current={draft} onPick={(s) => { setDraft(s.source); setConfig({ ...config, ...s.patch, source: s.source }); }} />
      {select("Capacity", "size", [[64, "64 B"], [128, "128 B"], [256, "256 B"], [512, "512 B"]])}
      {select("Block size", "block", [[8, "8 B"], [16, "16 B"], [32, "32 B"], [64, "64 B"]])}
      {select("Associativity", "ways", [[1, "Direct-mapped"], [2, "2-way"], [4, "4-way"], [8, "8-way"], [0, "Fully associative"]])}
      {select("Replacement", "policy", [["lru", "LRU"], ["fifo", "FIFO"], ["random", "Random"]])}
      {select("Write policy", "write", [["back", "Write-back"], ["through", "Write-through"]])}
      {select("On write miss", "allocate", [["write-allocate", "Write-allocate"], ["no-write-allocate", "No-write-allocate"]])}
      {cycles("Hit time (cycles)", "hitTime", 20)}
      {cycles("Miss penalty (cycles)", "missPenalty", 1000)}
    </div>
  );
}
