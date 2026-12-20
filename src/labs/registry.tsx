import type { ComponentType } from "react";
import type { BaseState, Engine, SimEvent } from "../engine/types";
import { counterEngine, type CounterConfig, type CounterState } from "./counter/engine";
import { CounterCanvas } from "./counter/CounterCanvas";
import { cpuEngine, SAMPLE, type CpuConfig, type CpuState } from "./cpu/engine";
import { CpuLabCanvas } from "./cpu/CpuLabCanvas";
import { CpuSetup } from "./cpu/CpuSetup";
import { CpuListing } from "./cpu/CpuListing";
import { ramEngine, SAMPLE as RAM_SAMPLE, type RamConfig, type RamState } from "./ram/ramEngine";
import { RamCanvas } from "./ram/RamCanvas";
import { RamSetup } from "./ram/RamSetup";
import { RamLog } from "./ram/RamLog";
import { pipelineEngine, type PipelineConfig, type PipelineState } from "./pipeline/engine";
import { PipelineCanvas } from "./pipeline/PipelineCanvas";
import { PipelineDock } from "./pipeline/PipelineDock";
import { PipelineSetup, PIPELINE_DEFAULT } from "./pipeline/PipelineSetup";
import { cacheEngine, DEFAULT_CONFIG as CACHE_DEFAULT, type CacheConfig, type CacheState } from "./cache/cacheEngine";
import { CacheCanvas } from "./cache/CacheCanvas";
import { CacheSetup } from "./cache/CacheSetup";
import { CacheStats } from "./cache/CacheStats";
import { logicEngine, LOGIC_DEFAULT, type LogicConfig, type LogicState } from "./logic/engine";
import { LogicCanvas } from "./logic/LogicCanvas";
import { LogicSetup } from "./logic/LogicSetup";
import { TruthTable } from "./logic/TruthTable";
import { techEngine, TECH_DEFAULT, type TechState } from "./techmap/engine";
import { TechCanvas } from "./techmap/TechCanvas";
import { TechSetup } from "./techmap/TechSetup";
import { TechDock } from "./techmap/TechDock";
import { seqEngine, SEQ_DEFAULT, type SeqConfig, type SeqState } from "./sequential/engine";
import { SeqCanvas } from "./sequential/SeqCanvas";
import { SeqSetup } from "./sequential/SeqSetup";
import { SeqDock } from "./sequential/SeqDock";

import { builderEngine, type BuilderState } from "./builder/engine";
import { EMPTY, type Board } from "./builder/model";
import { BuilderCanvas } from "./builder/BuilderCanvas";
import { BuilderSetup } from "./builder/BuilderSetup";
import { BuilderTable } from "./builder/BuilderTable";

export const LAB_GROUPS = ["Processor", "Memory", "Logic"] as const;
export type LabGroup = (typeof LAB_GROUPS)[number];

export interface LabDefinition<S extends BaseState, C> {
  id: string;
  title: string;
  /** Which heading the lab sits under in the lab picker. */
  group: LabGroup;
  /** Hidden labs stay reachable by address and in tests, but are not offered to learners. */
  hidden?: boolean;
  summary: string;
  engine: Engine<S, C>;
  defaultConfig: C;
  /** `states` holds every recorded state up to and including the current one, for views that draw history (the pipeline diagram). */
  Canvas: ComponentType<{ state: S; events: SimEvent[]; states?: S[]; config?: C; setConfig?: (c: C) => void }>;
  /** Old-style config controls, shown above the canvas. Labs that have not moved to the workspace use these. Changing config resets the run. */
  Controls?: ComponentType<{ config: C; setConfig: (c: C) => void }>;
  /** Workspace slot: the left column (code, options or parts). A lab with a `Setup` is shown in the workspace. `state` lets it show errors beside the field that caused them. */
  Setup?: ComponentType<{ config: C; setConfig: (c: C) => void; state: S }>;
  /** Workspace slot: the strip under the canvas (listing, table, diagram, log). */
  Dock?: { title: string; /** Starting height in px. Defaults to the shared dock height. */ height?: number; View: ComponentType<{ state: S; events: SimEvent[]; states?: S[]; config?: C; setConfig?: (c: C) => void }> };
  /** Workspace slot: a tab in the inspector, first in the list and open by default. For a table that can grow tall or wide, so the canvas keeps the whole middle of the screen. */
  Side?: { title: string; View: ComponentType<{ state: S; events: SimEvent[]; states?: S[]; config?: C; setConfig?: (c: C) => void }> };
}

/** Labs with a `Setup` slot use the shared workspace layout. The rest keep the old layout until they are moved. */
export const usesWorkspace = (lab: { Setup?: unknown }): boolean => lab.Setup !== undefined;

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
  group: "Logic",
  hidden: true,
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
  group: "Processor",
  title: "RISC-V single-cycle CPU",
  summary: "Write assembly, run it one instruction at a time, and watch the datapath, control signals and registers. Inject a fault to practise diagnosing it.",
  engine: cpuEngine,
  defaultConfig: { source: SAMPLE, fault: "none" },
  Canvas: CpuLabCanvas,
  Setup: CpuSetup,
  Dock: { title: "Program listing", View: CpuListing },
};

const ramLab: LabDefinition<RamState, RamConfig> = {
  id: "ram",
  group: "Memory",
  title: "RAM read and write",
  summary: "Send addresses to a 16-word memory, watch the decoder raise a word line, and compare SRAM with DRAM, where unrefreshed rows lose their data.",
  engine: ramEngine,
  defaultConfig: { kind: "dram", source: RAM_SAMPLE },
  Canvas: RamCanvas,
  Setup: RamSetup,
  Dock: { title: "Operation log", View: RamLog },
};

const cacheLab: LabDefinition<CacheState, CacheConfig> = {
  id: "cache",
  group: "Memory",
  title: "Cache explorer",
  summary: "Change capacity, block size, associativity and replacement policy, then replay an access pattern and see why one design works for it and another does not.",
  engine: cacheEngine,
  defaultConfig: CACHE_DEFAULT,
  Canvas: CacheCanvas,
  Setup: CacheSetup,
  Dock: { title: "Hit statistics", height: 220, View: CacheStats },
};

const pipelineLab: LabDefinition<PipelineState, PipelineConfig> = {
  id: "pipeline",
  group: "Processor",
  title: "Five-stage pipeline",
  summary: "Run a program through IF, ID, EX, MEM and WB. Switch forwarding, branch handling and hazard detection, and read the cycle-by-cycle diagram to see where every stall and flush comes from.",
  engine: pipelineEngine,
  defaultConfig: PIPELINE_DEFAULT,
  Canvas: PipelineCanvas,
  Setup: PipelineSetup,
  Dock: { title: "Cycle diagram and comparison", height: 240, View: PipelineDock },
};

const logicLab: LabDefinition<LogicState, LogicConfig> = {
  id: "logic",
  group: "Logic",
  title: "Logic gates and circuits",
  summary: "Build up from gates: multiplexers, decoders, encoders, adders and subtractors. Sweep every input row, watch the signal wave cross the gates, and inject a stuck-at fault to practise finding it.",
  engine: logicEngine,
  defaultConfig: LOGIC_DEFAULT,
  Canvas: LogicCanvas,
  Setup: LogicSetup,
  Dock: { title: "Truth table", height: 220, View: TruthTable },
};

const sequentialLab: LabDefinition<SeqState, SeqConfig> = {
  id: "sequential",
  group: "Logic",
  title: "Latches and flip-flops",
  summary: "Memory built from gates: SR and D latches, then master-slave D, T and JK flip-flops. Draw the input waves, watch the clock edge capture a value, and see a race when an SR latch is released badly.",
  engine: seqEngine,
  defaultConfig: SEQ_DEFAULT,
  Canvas: SeqCanvas,
  Setup: SeqSetup,
  Dock: { title: "Waveforms", height: 240, View: SeqDock },
};

const techLab: LabDefinition<TechState, LogicConfig> = {
  id: "techmap",
  group: "Logic",
  title: "Technology mapping",
  summary: "Rebuild one function from NAND gates only, NOR gates only, or FPGA lookup tables. Every version is checked against the original on every input row, and cell counts and depth are counted from the mapped netlists.",
  engine: techEngine,
  defaultConfig: TECH_DEFAULT,
  Canvas: TechCanvas,
  Setup: TechSetup,
  Dock: { title: "Cost comparison and truth table", height: 260, View: TechDock },
};

const builderLab: LabDefinition<BuilderState, Board> = {
  id: "builder",
  group: "Logic",
  title: "Circuit builder",
  summary: "Drag gates, multiplexers and decoders onto a board, wire them pin to pin, flip the switches and watch signals travel. Step through every input row, or pick a goal and let the simulator check it.",
  engine: builderEngine,
  defaultConfig: EMPTY,
  Canvas: BuilderCanvas,
  Setup: BuilderSetup,
  Side: { title: "Truth table", View: BuilderTable },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const labs: LabDefinition<any, any>[] = [cpuLab, pipelineLab, ramLab, cacheLab, logicLab, sequentialLab, techLab, builderLab, counterLab];

export interface PickerGroupData { label: string; options: { value: string; label: string }[] }

/** The labs a learner can pick, under their group headings, in the order of docs/UI_DESIGN.md section 6.1. */
export function labPickerGroups(): PickerGroupData[] {
  return LAB_GROUPS
    .map((g) => ({ label: g, options: labs.filter((l) => l.group === g && !l.hidden).map((l) => ({ value: l.id, label: l.title })) }))
    .filter((g) => g.options.length > 0);
}
