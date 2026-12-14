import type { Program } from "./asm";
import { Machine, type MachineOptions, type StepRecord } from "./machine";

/**
 * The recorded run of one program. Steps are recorded as they are first executed; going back reverts the
 * deltas, going forward again replays them, so any historical state is bit-exact and cheap to reach.
 * Panels read `records()` and the machine at the current position. They never recompute what the CPU did.
 */
export class Trace {
  readonly machine: Machine;
  private recs: StepRecord[] = [];
  private pos = 0;

  constructor(program: Program, opts: MachineOptions = {}) {
    this.machine = new Machine(program, opts);
  }

  /** Steps recorded so far. */
  get length(): number { return this.recs.length; }
  /** Steps applied to the machine right now. 0 is the initial state. */
  get position(): number { return this.pos; }
  /** True when the machine is at the final state of the run. */
  get atEnd(): boolean { return this.pos === this.recs.length && this.machine.halted; }
  records(): readonly StepRecord[] { return this.recs; }

  /** Replay the next recorded step, or execute a new one. Returns null at the end of the run. */
  forward(): StepRecord | null {
    if (this.pos < this.recs.length) {
      const r = this.recs[this.pos];
      this.machine.apply(r);
      this.pos++;
      return r;
    }
    const r = this.machine.step();
    if (!r) return null;
    this.recs.push(r);
    this.pos++;
    return r;
  }

  /** Undo the last applied step. Returns null at the start. */
  back(): StepRecord | null {
    if (this.pos === 0) return null;
    const r = this.recs[this.pos - 1];
    this.machine.revert(r);
    this.pos--;
    return r;
  }

  /** Move to the state after `n` steps. Going past the end of the run stops at the end. */
  seek(n: number): void {
    const target = Math.max(0, Math.floor(n));
    while (this.pos < target && this.forward()) { /* keep going */ }
    while (this.pos > target) this.back();
  }

  /** Execute to the end of the run (exit, fault or trace cap) and return the number of steps in it. */
  runToEnd(): number {
    while (this.forward()) { /* keep going */ }
    return this.recs.length;
  }
}
