import type { ComponentType } from "react";
import type { BaseState, Engine, SimEvent } from "../engine/types";
import { counterEngine, type CounterConfig, type CounterState } from "./counter/engine";
import { CounterCanvas } from "./counter/CounterCanvas";
import { cpuEngine, SAMPLE, type CpuConfig, type CpuState } from "./cpu/engine";
import { CpuCanvas } from "./cpu/CpuCanvas";
import { CpuControls } from "./cpu/CpuControls";
import { ramEngine, SAMPLE as RAM_SAMPLE, type RamConfig, type RamState } from "./ram/ramEngine";
import { RamCanvas } from "./ram/RamCanvas";
import { RamControls } from "./ram/RamControls";
import { cacheEngine, DEFAULT_CONFIG as CACHE_DEFAULT, type CacheConfig, type CacheState } from "./cache/cacheEngine";
import { CacheCanvas } from "./cache/CacheCanvas";
import { CacheControls } from "./cache/CacheControls";

export interface LabDefinition<S extends BaseState, C> {
  id: string;
  title: string;
  summary: string;
  engine: Engine<S, C>;
  defaultConfig: C;
  Canvas: ComponentType<{ state: S; events: SimEvent[] }>;
  /** Optional config controls. Changing config resets the run. */
  Controls?: ComponentType<{ config: C; setConfig: (c: C) => void }>;
}

function CounterControls({ config, setConfig }: { config: CounterConfig; setConfig: (c: CounterConfig) => void }) {
  return (
    <div className="config-row">
      <label>
        <input type="checkbox" checked={config.enabled} onChange={(e) => setConfig({ ...config, enabled: e.target.checked })} /> Enable
      </label>
      <label>
        Start value
        <input type="number" min={0} max={15} value={config.start} onChange={(e) => setConfig({ ...config, start: Number(e.target.value) & 0xf })} />
      </label>
    </div>
  );
}

const counterLab: LabDefinition<CounterState, CounterConfig> = {
  id: "counter",
  title: "Counter (engine test)",
  summary: "A 4-bit counter that proves the shared engine, controls and replay work.",
  engine: counterEngine,
  defaultConfig: { enabled: true, start: 0 },
  Canvas: CounterCanvas,
  Controls: CounterControls,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const cpuLab: LabDefinition<CpuState, CpuConfig> = {
  id: "cpu",
  title: "RISC-V single-cycle CPU",
  summary: "Write assembly, run it one instruction at a time, and watch the datapath, control signals and registers. Inject a fault to practise diagnosing it.",
  engine: cpuEngine,
  defaultConfig: { source: SAMPLE, fault: "none" },
  Canvas: CpuCanvas,
  Controls: CpuControls,
};

const ramLab: LabDefinition<RamState, RamConfig> = {
  id: "ram",
  title: "RAM read and write",
  summary: "Send addresses to a 16-word memory, watch the decoder raise a word line, and compare SRAM with DRAM, where unrefreshed rows lose their data.",
  engine: ramEngine,
  defaultConfig: { kind: "dram", source: RAM_SAMPLE },
  Canvas: RamCanvas,
  Controls: RamControls,
};

const cacheLab: LabDefinition<CacheState, CacheConfig> = {
  id: "cache",
  title: "Cache explorer",
  summary: "Change capacity, block size, associativity and replacement policy, then replay an access pattern and see why one design works for it and another does not.",
  engine: cacheEngine,
  defaultConfig: CACHE_DEFAULT,
  Canvas: CacheCanvas,
  Controls: CacheControls,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const labs: LabDefinition<any, any>[] = [cpuLab, ramLab, cacheLab, counterLab];

export interface PlannedLab { id: string; title: string; phase: string }
export const plannedLabs: PlannedLab[] = [
  { id: "pipeline", title: "Five-stage pipeline", phase: "Phase 3" },
];