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
import { pipelineEngine, type PipelineConfig, type PipelineState } from "./pipeline/engine";
import { PipelineCanvas } from "./pipeline/PipelineCanvas";
import { PipelineControls, PIPELINE_DEFAULT } from "./pipeline/PipelineControls";
import { cacheEngine, DEFAULT_CONFIG as CACHE_DEFAULT, type CacheConfig, type CacheState } from "./cache/cacheEngine";
import { CacheCanvas } from "./cache/CacheCanvas";
import { CacheControls } from "./cache/CacheControls";
import { logicEngine, LOGIC_DEFAULT, type LogicConfig, type LogicState } from "./logic/engine";
import { LogicCanvas } from "./logic/LogicCanvas";
import { LogicControls } from "./logic/LogicControls";

export interface LabDefinition<S extends BaseState, C> {
  id: string;
  title: string;
  summary: string;
  engine: Engine<S, C>;
  defaultConfig: C;
  /** `states` holds every recorded state up to and including the current one, for views that draw history (the pipeline diagram). */
  Canvas: ComponentType<{ state: S; events: SimEvent[]; states?: S[] }>;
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

const pipelineLab: LabDefinition<PipelineState, PipelineConfig> = {
  id: "pipeline",
  title: "Five-stage pipeline",
  summary: "Run a program through IF, ID, EX, MEM and WB. Switch forwarding, branch handling and hazard detection, and read the cycle-by-cycle diagram to see where every stall and flush comes from.",
  engine: pipelineEngine,
  defaultConfig: PIPELINE_DEFAULT,
  Canvas: PipelineCanvas,
  Controls: PipelineControls,
};

const logicLab: LabDefinition<LogicState, LogicConfig> = {
  id: "logic",
  title: "Logic gates and circuits",
  summary: "Build up from gates: multiplexers, decoders, encoders, adders and subtractors. Sweep every input row, watch the signal wave cross the gates, and inject a stuck-at fault to practise finding it.",
  engine: logicEngine,
  defaultConfig: LOGIC_DEFAULT,
  Canvas: LogicCanvas,
  Controls: LogicControls,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const labs: LabDefinition<any, any>[] = [cpuLab, pipelineLab, ramLab, cacheLab, logicLab, counterLab];

export interface PlannedLab { id: string; title: string; phase: string }
export const plannedLabs: PlannedLab[] = [];
