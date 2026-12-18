import type { Program } from "./asm";
import { CODE_BASE } from "./memmap";
import { Trace } from "./trace";

/** Moves through one Trace by source line or instruction, and tells React when the position changed. */
export class DebugSession {
  readonly trace: Trace;
  version = 0;
  running = false;
  /** The records the last move covered, as [from, to). Panels highlight what they changed. */
  span: [number, number] = [0, 0];
  private home = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<() => void>();

  constructor(readonly program: Program) {
    this.trace = new Trace(program);
    this.walk(true);
    this.home = this.trace.position;
    this.span = [this.home, this.home];
  }

  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  getVersion = () => this.version;

  lineAt(pc: number): number | null { return this.program.srcLines[(pc - CODE_BASE) >> 2] ?? null; }
  /** The C line about to run (or the faulting line). */
  get line(): number | null { return this.lineAt(this.trace.machine.pc); }
  /** The position the run starts at: the first statement of main. The timeline begins here. */
  get start(): number { return this.home; }
  /** Steps recorded so far. After `recordAll` this is the whole run. */
  get length(): number { return this.trace.length; }
  get canBack(): boolean { return this.trace.position > this.home; }
  get canStep(): boolean { return !this.trace.atEnd; }

  /** True where line stepping rests: a new line, a function body, a loop turning back, or the end. Never inside a prologue. */
  private isStop(): boolean {
    const { machine: m, position } = this.trace;
    if (this.trace.atEnd) return true;
    const line = this.line;
    if (line === null) return false;
    const funcs = this.program.debug?.funcs ?? [];
    if (funcs.some((f) => m.pc >= this.program.labels[f.name] && m.pc < f.bodyAt)) return false;
    const prev = this.trace.records()[position - 1];
    return !prev || prev.line !== line || prev.nextPc <= prev.pc || funcs.some((f) => f.bodyAt === m.pc);
  }

  private walk(forward: boolean): void {
    while (forward ? this.trace.forward() : this.trace.position > this.home && this.trace.back()) {
      if (this.isStop()) break;
    }
  }

  private move(go: () => void): void {
    const from = this.trace.position;
    go();
    const to = this.trace.position;
    this.span = [Math.min(from, to), Math.max(from, to)];
    this.emit();
  }
  private emit(): void { this.version++; this.listeners.forEach((f) => f()); }

  nextLine = () => this.move(() => this.walk(true));
  prevLine = () => this.move(() => this.walk(false));
  nextInstr = () => this.move(() => { this.trace.forward(); });
  prevInstr = () => this.move(() => { if (this.canBack) this.trace.back(); });
  reset = () => { this.pause(); this.move(() => this.trace.seek(this.home)); this.span = [this.home, this.home]; };

  /** Runs the program to its end once and comes back to where it was, so the timeline knows how long the whole run is. */
  recordAll(): void {
    const at = this.trace.position;
    this.trace.runToEnd();
    this.trace.seek(at);
    this.span = [at, at];
    this.emit();
  }

  /** Jump to the state after `n` steps and highlight what the last of them did. */
  seek(n: number): void {
    this.trace.seek(Math.max(this.home, n));
    this.span = [Math.max(this.home, this.trace.position - 1), this.trace.position];
    this.emit();
  }

  play(): void {
    if (this.running || !this.canStep) return;
    this.running = true;
    this.timer = setInterval(() => { this.nextLine(); if (!this.canStep) this.pause(); }, 500);
    this.emit();
  }
  pause = () => {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    if (this.running) { this.running = false; this.emit(); }
  };
}
