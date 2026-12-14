# Hardware Engineering Platform — Roadmap

Goal: build an interactive hardware engineering platform where students simulate, predict, debug and design hardware. Simulation is the product; animation is the interface.

## Operating rules

- One source of truth: the simulation engine. Renderer, inspector, waveform and explanations only read its state/event log.
- One exceptional lab beats many shallow ones. Ship CPU first.
- Every lesson ends in a challenge that is checked by the simulator, not by multiple choice.
- Label every model: Conceptual, Functional, Cycle-accurate, RTL. Never fake area/power/frequency numbers.
- Label every metric as measured, simulated or inferred. A simulated address or cycle count is never shown as if it were real hardware.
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

## Phase 4 — Cross-layer debugger (Weeks 31–42)

An execution observability and systems-learning environment, not a conventional debugger. It does not only say where the bug is. It shows what the machine did, why, and what each operation changed. Core capability: select any operation in a C program and follow its consequences through memory, CPU and cache.

Principles for this phase:

- The visualisation consumes the execution trace. It never invents what the CPU, memory or cache did.
- All six views follow one timeline. Click a pointer and see the source line that changed it. Click an instruction and see its register and memory changes. No unrelated dashboards.
- Everything in this phase is simulated and labelled so. Addresses belong to Siliconia's execution model, never to the user's real RAM. Simulated cycles are not real CPU cycles.
- Complexity is never shown as a live Big-O reading. Show operation counts, input size, recursion depth and peak memory, then an estimate from runs at several input sizes, labelled as an estimate with its evidence.
- Trace first, panels second. Build the trace and replay infrastructure before any visual panel.

Scope, in build order:

1. **Compiler and runtime decision (Weeks 31–32).** One time-boxed spike to choose between (a) a small C-subset compiler written in TypeScript that targets RV32I and emits an exact source map, and (b) an existing toolchain compiled to WASM with debug-info parsing. Criteria: source-map accuracy, bundle size, and whether the self-contained double-click build (`dist/index.html`) survives.
2. **Source mapping.** Every executed instruction maps back to a source line.
3. **Trace engine.** Extend the existing engine `Event` contract rather than adding a second schema. Record instructions, register changes, memory read/write/allocate/free, simulated cycles, and a provenance tag per event. Snapshots plus reverse deltas for step-back. A trace size cap with a clear message when a program runs too long.
4. **Memory explorer.** Stack, heap, globals, code, raw bytes, allocation table. A simulated `malloc`/`free` runtime inside the simulator, so allocation state is exact.
5. **Pointer and object visualiser.** Pointer relationships, aliasing, null and dangling pointers. Exact detection of use-after-free, double free and out-of-bounds access, because the simulator owns the allocation table.
6. **CPU and cache view.** Reuse the existing CPU datapath and registers. Feed the program's memory accesses into the existing cache lab so a student sees which source line causes which misses.
7. **Replay.** Forward, back, pause and inspect any historical state, bit-exact.
8. **Complexity experiments.** Operation counters and input-size sweeps (for example 100, 200, 400, 800) with an empirical growth fit, labelled as an estimate.
9. **Debug challenges and lessons.** About 10 challenges and 3–4 lessons: pointers, stack vs heap, linked lists, arrays and bounds. New types: predict the heap (predict memory and pointer state after given lines), find the memory bug (name the line and the kind of bug). Same rules as Phase 2: one reference solution, hidden cases, numbers from the simulator, never typed by hand.

Language scope: a controlled C subset first (int, char, pointers, arrays, structs, functions, recursion, loops, `malloc`/`free`, a tiny library). C++ (`new`/`delete`, classes) comes later, once the C subset is solid.

Verification: 10 reference C programs with expected outputs produced by native gcc, checked in tests. A test that stepping forward then back returns a state identical to the original. Every number in a lesson pinned to the engine, as in Phase 3.

Exit: a student with introductory C knowledge, in one 20-minute session with no help, finds and explains a dangling-pointer bug and an off-by-one write using the debugger. Pre/post test, as in Phase 1: do they predict pointer and heap outcomes better after using the debugger than after a static explanation?

Out of scope for this phase: operating-system views (processes, threads, system calls, context switches, page faults, virtual memory), real hardware performance counters, a native or Linux backend, multi-file projects, C++. These move to Phase 7.

What to cut first, in this order:

1. Input-size sweep UI. Keep the operation counters.
2. Cache integration (item 6).
3. Pipeline-cycle view of the same trace (optional extra, not scheduled).
4. Reduce the debug challenges from 10 to 5.

Never cut: trace and replay correctness tests, provenance labels, the cross-check of compiled programs against gcc outputs.

## Phase 5 — Public launch (Weeks 43–48)

- Free: intro curriculum, selected labs, basic challenges. Pro: advanced paths, full labs, projects, interview prep.
- Initial Interview Studio: flash questions and scenario questions with follow-ups, graded against rubrics; simulator remains the authority on correctness.
- Accessibility pass: keyboard navigation, reduced motion, non-colour-only signal coding.
- Content review: every explanation checked against a textbook or reference simulator.

Exit: public product with ~12–15 lessons and 25–40 challenges.

## Phase 6 — Hardware design (after launch)

- Verilog/SystemVerilog editor, compile and simulate (Verilator or Icarus on the server or WASM), waveform viewer.
- RTL challenges: ALU, FIFO, register file, FSM controller; then projects (build an ALU → basic CPU).
- Portfolio export for completed projects.

## Phase 7 — Full systems (later)

Out-of-order, multicore and coherence, virtual memory, GPU explorer, microcontroller/SoC explorer, DMA and buses, accelerators. Add only one at a time, each built on the existing engine contract.

Also here: a Linux execution backend for real process and operating-system observability (system calls, threads, scheduling, page faults, file descriptors, hardware counters), running in an isolated sandbox. Only events from this backend may be tagged "measured". Never fake Linux events inside the RISC-V simulation.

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

From Phase 4: debugger sessions that finish a traced run and are followed by a passed debug challenge.

## Risks

- Scope creep into GPU/MCU/RTL too early. Mitigation: Phase gates above.
- Animations drifting from the engine. Mitigation: renderer reads events only; no hand-authored state.
- Incorrect content. Mitigation: reference simulators plus test cases for every lesson.
- Solo bandwidth. Mitigation: shrink each phase's challenge/lesson count before extending its timeline.
- Debugger: the compiler is the biggest unknown. A C-subset compiler is a project of its own, and a toolchain in WASM may break the self-contained build. Mitigation: the Weeks 31–32 spike, and a small language subset.
- Debugger: reporting false information is worse than an ordinary debugger. Mitigation: provenance labels on every metric, and the trace as the only source for every panel.
- Debugger: large traces on the main thread. Web Workers were deferred earlier; this phase probably triggers them. Mitigation: a trace size cap first, workers if the cap is too tight.
- Debugger: scope creep into operating-system views. Mitigation: they are out of scope until Phase 7.
- Debugger: existing tools already cover parts of this (Python Tutor for step-by-step pointer and heap visualisation, rr for record and replay). Differentiation is the integration of source, memory, CPU and cache in one timeline, not pointer pictures or backward stepping alone.

## Open decisions

- Server-side vs in-browser RTL simulation (decide at Phase 6).
- Language: English first or English plus Turkish.
- Open-source the engine or keep closed.
- Debugger compiler: decided in the Weeks 31–32 spike, an own C-subset compiler in TypeScript targeting RV32IM. Reasons and evidence in docs/DEBUGGER_SPIKE.md.
- Debugger scope after the C subset: when to add C++.
- Whether the debugger is free or Pro.