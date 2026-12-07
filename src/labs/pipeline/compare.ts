import { pipelineEngine, type BranchPolicy, type PipelineConfig, type PipelineState } from "./engine";

/** The two settings that differ between the sides of a comparison. Hazard detection is always on, so both sides compute the same answer. */
export interface Setup { forwarding: boolean; branch: BranchPolicy }

export interface RunSummary {
  setup: Setup;
  cycles: number; retired: number; cpi: number | null;
  stalls: number; flushed: number; branches: number; mispredicts: number;
  finishedBy: "program" | "limit" | "error";
  error: string | null;
  /** Every state from cycle 0 to the end, for drawing diagrams. */
  states: PipelineState[];
}

const SAFETY = 2100;

/** Runs one setup to the end on a fresh engine. Pure: no timers, no UI. */
export function summarise(source: string, setup: Setup): RunSummary {
  const config: PipelineConfig = { source, forwarding: setup.forwarding, branch: setup.branch, hazardDetection: true };
  let state = pipelineEngine.init(config);
  const states = [state];
  let finishedBy: RunSummary["finishedBy"] = "program";
  if (state.error) {
    return { setup, cycles: 0, retired: 0, cpi: null, stalls: 0, flushed: 0, branches: 0, mispredicts: 0, finishedBy: "error", error: state.error, states };
  }
  for (let i = 0; i < SAFETY; i++) {
    const r = pipelineEngine.step(state);
    state = r.state;
    states.push(state);
    if (r.halted) {
      if (r.events.some((e) => e.kind === "fault")) finishedBy = "error";
      else if (r.events.some((e) => e.kind === "halt" && e.detail.startsWith("Stopped after"))) finishedBy = "limit";
      break;
    }
  }
  const { retired, stalls, flushed, branches, mispredicts } = state.stats;
  return {
    setup, cycles: state.cycle, retired, cpi: retired ? state.cycle / retired : null,
    stalls, flushed, branches, mispredicts, finishedBy, error: null, states,
  };
}

export interface Comparison {
  a: RunSummary; b: RunSummary;
  /** Both sides ended with the same registers and memory. */
  sameResult: boolean;
  faster: "a" | "b" | "tie";
  /** How many cycles the faster side saves. */
  cyclesSaved: number;
}

export function compare(source: string, a: Setup, b: Setup): Comparison {
  const ra = summarise(source, a);
  const rb = summarise(source, b);
  const last = (r: RunSummary) => r.states[r.states.length - 1];
  const same = ra.finishedBy === "program" && rb.finishedBy === "program" &&
    JSON.stringify([last(ra).regs, last(ra).mem]) === JSON.stringify([last(rb).regs, last(rb).mem]);
  const usable = ra.finishedBy === "program" && rb.finishedBy === "program";
  const diff = ra.cycles - rb.cycles;
  return { a: ra, b: rb, sameResult: same, faster: !usable || diff === 0 ? "tie" : diff < 0 ? "a" : "b", cyclesSaved: usable ? Math.abs(diff) : 0 };
}
