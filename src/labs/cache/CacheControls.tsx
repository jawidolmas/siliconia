import { useState } from "react";
import { DEFAULT_CONFIG, SAMPLE, type CacheConfig } from "./cacheEngine";

export function CacheControls({ config, setConfig }: { config: CacheConfig; setConfig: (c: CacheConfig) => void }) {
  const [draft, setDraft] = useState(config.source);
  const upd = (p: Partial<CacheConfig>) => setConfig({ ...config, source: draft, ...p });
  const sel = <K extends keyof CacheConfig>(label: string, key: K, opts: [string | number, string][]) => (
    <label>
      {label}
      <select value={String(config[key])} onChange={(e) => upd({ [key]: typeof config[key] === "number" ? Number(e.target.value) : e.target.value } as Partial<CacheConfig>)}>
        {opts.map(([v, t]) => <option key={v} value={String(v)}>{t}</option>)}
      </select>
    </label>
  );
  return (
    <div className="cpu-controls">
      <label className="grow">
        Memory accesses: R address, W address, or just an address. Add x4 to repeat. Addresses are 16 bits (0x0000 to 0xFFFF).
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={7} spellCheck={false} />
      </label>
      <div className="config-row wrap">
        {sel("Capacity", "size", [[64, "64 B"], [128, "128 B"], [256, "256 B"], [512, "512 B"]])}
        {sel("Block size", "block", [[8, "8 B"], [16, "16 B"], [32, "32 B"], [64, "64 B"]])}
        {sel("Associativity", "ways", [[1, "Direct-mapped"], [2, "2-way"], [4, "4-way"], [8, "8-way"], [0, "Fully associative"]])}
        {sel("Replacement", "policy", [["lru", "LRU"], ["fifo", "FIFO"], ["random", "Random"]])}
        {sel("Write policy", "write", [["back", "Write-back"], ["through", "Write-through"]])}
        {sel("On write miss", "allocate", [["write-allocate", "Write-allocate"], ["no-write-allocate", "No-write-allocate"]])}
        <label>Hit time (cycles)<input type="number" min={1} max={20} value={config.hitTime} onChange={(e) => upd({ hitTime: Math.max(1, Number(e.target.value) || 1) })} /></label>
        <label>Miss penalty (cycles)<input type="number" min={1} max={1000} value={config.missPenalty} onChange={(e) => upd({ missPenalty: Math.max(1, Number(e.target.value) || 1) })} /></label>
      </div>
      <div className="config-row">
        <button className="primary" onClick={() => setConfig({ ...config, source: draft })}>Apply and reset</button>
        <button onClick={() => { setDraft(SAMPLE); setConfig({ ...DEFAULT_CONFIG }); }}>Load sample</button>
      </div>
    </div>
  );
}
