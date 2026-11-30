# Engine contract

Every lab implements `Engine<S, C>` from `src/engine/types.ts`.

1. `init(config)` builds the initial state. Pure.
2. `step(state)` advances exactly one cycle and returns `{ state, events, halted }`. Pure, deterministic, immutable.
3. `inspect(state)` returns rows for the state inspector.

Rules
- State is JSON-serialisable (save, share, replay).
- Canvas, inspector, timeline and explanation read only state and events. No lab-specific simulation logic in UI code.
- A lab declares its fidelity: conceptual, functional, cycle-accurate or rtl. The UI always shows it.
- `Runner` records every frame, so step-back, seek and breakpoints are exact.

Add a lab
1. Create `src/labs/<name>/engine.ts` and a canvas component.
2. Register it in `src/labs/registry.tsx` and add tests beside the engine.
