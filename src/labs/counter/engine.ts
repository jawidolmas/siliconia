import type { BaseState, Engine } from "../../engine/types";

export interface CounterConfig {
  enabled: boolean;
  start: number;
}
export interface CounterState extends BaseState {
  count: number; // 0..15
  enabled: boolean;
}

const MAX_CYCLES = 64;

export const counterEngine: Engine<CounterState, CounterConfig> = {
  id: "counter",
  fidelity: "cycle-accurate",
  init: (c) => ({ cycle: 0, count: c.start & 0xf, enabled: c.enabled }),
  step(s) {
    const cycle = s.cycle + 1;
    if (!s.enabled) {
      return {
        state: { ...s, cycle },
        events: [{ cycle, component: "counter", kind: "hold", detail: `Enable is low, count stays ${s.count}` }],
        halted: cycle >= MAX_CYCLES,
      };
    }
    const next = (s.count + 1) & 0xf;
    const wrapped = next === 0;
    return {
      state: { ...s, cycle, count: next },
      events: [
        { cycle, component: "counter", kind: wrapped ? "wrap" : "tick", detail: wrapped ? "15 + 1 overflows 4 bits, count wraps to 0" : `Count ${s.count} becomes ${next}`, before: s.count, after: next },
      ],
      halted: cycle >= MAX_CYCLES,
    };
  },
  inspect: (s) => [
    { group: "Counter", name: "count (dec)", value: String(s.count) },
    { group: "Counter", name: "count (hex)", value: "0x" + s.count.toString(16).toUpperCase() },
    { group: "Counter", name: "count (bin)", value: s.count.toString(2).padStart(4, "0") },
    { group: "Inputs", name: "enable", value: s.enabled ? "1" : "0" },
    { group: "Clock", name: "cycle", value: String(s.cycle) },
  ],
};
