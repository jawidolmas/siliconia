# Hardware Engineering Platform — Roadmap

Goal: build an interactive hardware engineering platform where students simulate, predict, debug and design hardware. Simulation is the product; animation is the interface.

## Operating rules

- One source of truth: the simulation engine. Renderer, inspector, waveform and explanations only read its state/event log.
- One exceptional lab beats many shallow ones. Ship CPU first.
- Every lesson ends in a challenge that is checked by the simulator, not by multiple choice.
- Label every model: Conceptual, Functional, Cycle-accurate, RTL. Never fake area/power/frequency numbers.
- No social features, XP, streaks or leaderboards until learners return on their own.
- Time-box every phase. If a phase overruns by 50%, cut scope, not quality.

## Phase 0 — Foundation (Weeks 1–3)

Decisions and skeleton, no UI polish.

- Stack: TypeScript, React, SVG/Canvas for datapaths, Web Workers for simulation, Vite. Three.js only for the cinematic intro later.
- Define the shared engine contract: `State`, `step()`, `stepBack()`, `reset()`, `Event` (type, cycle, component, before/after), serialisable snapshots for replay.
- Define fidelity tags and a shared control bar (play, pause, step, back, speed, breakpoint).
- Repo layout: `engine/`, `labs/`, `ui-kit/`, `content/`, `challenges/`.
- Write 20 target RV32I instructions and 10 test programs with expected register/memory results.

Exit: engine contract documented; a toy counter simulation runs through the shared controls with step-back working.

## Phase 1 — Proof of concept (Weeks 4–10)

Three demos on the shared engine.

1. RISC-V single-cycle CPU (RV32I subset): assembler, decoder, ALU, register file, memory, PC. Datapath view with live signals, state inspector, editable instruction/memory/registers, timeline.
2. RAM read/write: address decoder, word/bit lines, SRAM vs DRAM comparison.
3. Cache simulator: direct-mapped / set-associative / fully associative, tag-index-offset split, LRU/FIFO/Random, hit/miss rate, AMAT, editable access trace and config.

Verification: unit tests against the 10 reference programs; cache results cross-checked against a hand-computed set and an existing reference simulator.

Exit: 10–15 Computer Engineering students test all three. Measure: did they predict outcomes better after interacting than after a static explanation? Do they ask to continue? If not, fix before building more.

## Phase 2 — Challenge engine + first curriculum (Weeks 11–20)

- Challenge runner: public and hidden cases, expected vs actual, trace on failure, progressive hints, editorial solution.
- Challenge types to ship first: Predict the execution, Find the bug (faulty control signal), Configure the architecture (cache).
- 25 challenges and 8–10 lessons: binary/data representation, ALU, registers, single-cycle CPU, memory hierarchy, cache.
- Accounts, saved experiments, progress.
- Prerequisite graph with mastery earned only through predictions and challenges.

Exit: a student can go from zero to solving a cache-config challenge in one 15–20 minute session with no help from you.

## Phase 3 — Pipeline lab + retention (Weeks 21–30)

- Five-stage pipeline: forwarding on/off, stalls, flushes, branch prediction, cycle-by-cycle diagram, compare two configurations side by side.
- Daily loop: recall (2) → discover (5) → experiment (5) → challenge (5) → explain (2).
- Spaced revision with fresh examples of weak concepts.
- Weekly mission (e.g. fix a broken pipeline).
- Dashboard with three actions: Continue learning, Enter the lab, Solve a challenge.
- Cinematic 3D intro for the CPU, then cut to the 2D datapath.

Exit: day-7 retention measured on real users; at least 30 weekly active learners completing a simulation plus a challenge.

## Phase 4 — Public launch (Weeks 31–36)

- Free: intro curriculum, selected labs, basic challenges. Pro: advanced paths, full labs, projects, interview prep.
- Initial Interview Studio: flash questions and scenario questions with follow-ups, graded against rubrics; simulator remains the authority on correctness.
- Accessibility pass: keyboard navigation, reduced motion, non-colour-only signal coding.
- Content review: every explanation checked against a textbook or reference simulator.

Exit: public product with \~12–15 lessons and 25–40 challenges.

## Phase 5 — Hardware design (after launch)

- Verilog/SystemVerilog editor, compile and simulate (Verilator or Icarus on the server or WASM), waveform viewer.
- RTL challenges: ALU, FIFO, register file, FSM controller; then projects (build an ALU → basic CPU).
- Portfolio export for completed projects.

## Phase 6 — Full systems (later)

Out-of-order, multicore and coherence, virtual memory, GPU explorer, microcontroller/SoC explorer, DMA and buses, accelerators. Add only one at a time, each built on the existing engine contract.

## First 30 days checklist

- [ ] Write the engine contract and event schema (2 pages)
- [ ] Set up repo, CI and test harness
- [ ] Implement RV32I subset with 10 reference programs passing
- [ ] Build the shared control bar and step-back replay
- [ ] Render a basic datapath driven only by engine events
- [ ] Build the cache model with tests before any cache UI
- [ ] Recruit 10–15 testers from your department

## Metrics

North star: weekly learners who complete a simulation experiment and then pass a related challenge. Also track first-session activation, first-challenge completion, day-7 and day-30 retention, and pre/post-test improvement. Ignore raw time-on-site.

## Risks

- Scope creep into GPU/MCU/RTL too early. Mitigation: Phase gates above.
- Animations drifting from the engine. Mitigation: renderer reads events only; no hand-authored state.
- Incorrect content. Mitigation: reference simulators plus test cases for every lesson.
- Solo bandwidth. Mitigation: shrink each phase's challenge/lesson count before extending its timeline.

## Open decisions

- Server-side vs in-browser RTL simulation (decide at Phase 5).
- Language: English first or English plus Turkish.
- Open-source the engine or keep closed.
