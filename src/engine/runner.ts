import type { BaseState, Engine, StepResult } from "./types";

export interface RunnerSnapshot<S extends BaseState> {
  frame: StepResult<S>;
  index: number;
  length: number;
  running: boolean;
  speedMs: number;
  canBack: boolean;
  canStep: boolean;
  breakpoints: number[];
  history: StepResult<S>[];
}

/** Records every frame so stepping backward and seeking are exact (deterministic replay). */
export class Runner<S extends BaseState, C> {
  private frames: StepResult<S>[] = [];
  private idx = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private speedMs = 400;
  private bps = new Set<number>();
  private listeners = new Set<() => void>();
  private snap!: RunnerSnapshot<S>;

  constructor(private engine: Engine<S, C>, private config: C) {
    this.reset();
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  getSnapshot = () => this.snap;

  setConfig(config: C) {
    this.config = config;
    this.reset();
  }

  reset() {
    this.stopTimer();
    this.frames = [{ state: this.engine.init(this.config), events: [], halted: false }];
    this.idx = 0;
    this.emit();
  }

  step() {
    const cur = this.frames[this.idx];
    if (this.idx < this.frames.length - 1) this.idx++;
    else if (!cur.halted) {
      this.frames.push(this.engine.step(cur.state));
      this.idx++;
    }
    this.emit();
  }

  back() {
    if (this.idx > 0) this.idx--;
    this.emit();
  }

  seek(i: number) {
    this.idx = Math.max(0, Math.min(i, this.frames.length - 1));
    this.emit();
  }

  play() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.step();
      const f = this.frames[this.idx];
      if (f.halted || this.bps.has(f.state.cycle)) this.pause();
    }, this.speedMs);
    this.emit();
  }

  pause() {
    this.stopTimer();
    this.emit();
  }

  setSpeed(ms: number) {
    this.speedMs = ms;
    if (this.timer) {
      this.stopTimer();
      this.play();
    }
  }

  toggleBreakpoint(cycle: number) {
    if (this.bps.has(cycle)) this.bps.delete(cycle);
    else this.bps.add(cycle);
    this.emit();
  }

  dispose() {
    this.stopTimer();
    this.listeners.clear();
  }

  private stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private emit() {
    const frame = this.frames[this.idx];
    this.snap = {
      frame,
      index: this.idx,
      length: this.frames.length,
      running: this.timer !== null,
      speedMs: this.speedMs,
      canBack: this.idx > 0,
      canStep: !frame.halted || this.idx < this.frames.length - 1,
      breakpoints: [...this.bps].sort((a, b) => a - b),
      history: this.frames,
    };
    this.listeners.forEach((l) => l());
  }
}
