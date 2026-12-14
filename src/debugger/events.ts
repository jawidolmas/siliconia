import type { SimEvent } from "../engine/types";

/**
 * Where a fact in the trace came from.
 *  - core: the simulated CPU executed an instruction.
 *  - runtime: Siliconia's simulated runtime did it (exit, print, later malloc and free).
 *  - derived: computed afterwards from the trace (for example a complexity estimate). Never a measured fact about the program.
 * Every panel shows this tag, so nothing on screen is presented as more certain than it is.
 */
export type Provenance = "core" | "runtime" | "derived";

/** The engine event, extended rather than replaced: any panel that reads `SimEvent` still works. */
export interface DebugEvent extends SimEvent {
  provenance: Provenance;
  /** Address of the instruction that caused it. */
  pc: number;
  /** Source line of that instruction, or null for startup code that has no source line. */
  line: number | null;
}
