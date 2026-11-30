/** Shared engine contract. Every lab (CPU, cache, RAM, ...) implements `Engine`. */

export type Fidelity = "conceptual" | "functional" | "cycle-accurate" | "rtl";

/** One thing that happened in one cycle. Renderer, inspector, timeline and explanations read ONLY these + state. */
export interface SimEvent {
  cycle: number;
  component: string; // e.g. "alu", "regfile", "cache.L1"
  kind: string; // e.g. "read", "write", "hit", "miss", "stall"
  detail: string; // human-readable one-liner
  before?: unknown;
  after?: unknown;
}

/** Engine state must be immutable and JSON-serialisable (replay, save, share). */
export interface BaseState {
  cycle: number;
}

export interface StepResult<S extends BaseState> {
  state: S;
  events: SimEvent[];
  halted: boolean;
}

export interface InspectorRow {
  group: string;
  name: string;
  value: string;
}

export interface Engine<S extends BaseState, C> {
  id: string;
  fidelity: Fidelity;
  /** Build the initial state from a config. Must be pure. */
  init(config: C): S;
  /** Advance exactly one cycle. Must be pure and deterministic. */
  step(state: S): StepResult<S>;
  /** Flatten state into rows for the state inspector. */
  inspect(state: S): InspectorRow[];
}
