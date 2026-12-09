# Phase 3 plan: pipeline lab and retention

Roadmap goal: weeks 21 to 30. See `Hardware Engineering Platform — Roadmap.md`, Phase 3.

## Decisions made at the start of Phase 3

| Decision | Choice | Consequence |
|---|---|---|
| Accounts (old Phase 2 step 10) | **Skipped for now.** Owner's call. | Progress stays in the browser. Nothing syncs. Day-7 retention on real users cannot be measured without identity, so that part of the Phase 3 exit is blocked until accounts are built. A JSON export and import (about 1 day) is the only stopgap. |
| Phase 2 exit test | Still not run. | Carried forward. Run it whenever testers are available. |
| Where answers are checked | In the browser, as in Phase 2. | Unchanged. Move to a server before any Pro tier, certificate or interview feature. |

## Where we are

| Step | What | State |
|---|---|---|
| 1 | Pipeline engine: five stages, forwarding on/off, stalls, flush, stall vs predict-not-taken, optional broken hazard unit. Cross-checked against the single-cycle CPU on all 10 reference programs in 4 configurations. Exact cycle counts tested. | Done |
| 2 | Dynamic branch prediction: 1-bit and 2-bit table with target buffer, mispredict flush. Exact mispredict counts tested on nested loops. | Done |
| 3 | Pipeline lab screen: five-stage canvas with stall, flush and forwarding marks, cycle-by-cycle diagram built from recorded states (`diagram.ts`, tested against textbook layouts), controls for forwarding, branch policy and hazard detection. Registered in `labs/registry.tsx`; `plannedLabs` is now empty. | Done |
| 4 | Compare two configurations on the same program: cycles, CPI, stalls, squashes and mispredicts, plus both diagrams side by side (`compare.ts`, `PipelineCompare.tsx`). Both sides run with hazard detection on, so they must agree on the final answer. | Done |
| 5 | Pipeline challenges and lessons. Five challenges (`catalog-wave4.ts`: predict, find-the-bug, configure) are in `CATALOG`. Two lessons close them: `pipelining-and-data-hazards` and `control-hazards-and-branch-prediction`. Five concepts added to the graph (pipelining, data-hazards, forwarding, control-hazards, branch-prediction). The Arena has forms for the three pipeline types. Every lesson number is pinned to the pipeline engine in `lessons.test.ts`. | Done |
| 6 | Daily loop: recall (2), discover (5), experiment (5), challenge (5), explain (2) minutes, 19 in all. Spaced revision of learned concepts (1, 3, 7, 14, 30 day intervals) with fresh examples whose answers come from the simulators. Screen: Daily loop in the menu. Contract: `DAILY_LOOP.md`. | Done |
| 7 | Weekly mission and home screen. First mission `fix-a-broken-pipeline`: see the damage in the lab, then predict, diagnose and repair with three existing pipeline challenges, passed this week (Monday to Sunday). Home is the first screen: Continue learning, Enter the lab, Solve a challenge, the mission and today's loop. Contract: `WEEKLY_MISSION.md`. | Done |
| 8 | Cinematic 3D intro for the CPU, then cut to the 2D datapath. | |
| 9 | Local instrumentation extended: active length of a visit, days you came back, daily loop completion, mission completion. Export and import of progress as JSON, on Home. Contract: `INSTRUMENTATION.md`. | Done |

Each step ends with `npm test` green. One commit per file.

## Pipeline model (step 1, as built)

Fidelity label: cycle-accurate. Every choice below is shown in the lab, nothing is hidden.

- Stages IF, ID, EX, MEM, WB. The register file writes in the first half of a cycle and reads in the second.
- Branches and jumps resolve in EX. A taken branch or jump squashes two instructions.
- Forwarding on: EX reads from EX/MEM and MEM/WB. A load followed by a user of its result stalls one cycle.
- Forwarding off: an instruction waits in ID until its producer has left MEM. Distance 1 costs 2 stalls, distance 2 costs 1, distance 3 costs none.
- Control hazards: `stall` holds fetch until the branch resolves (2 cycles on every branch). `not-taken` fetches on and flushes when the branch is taken.
- A store that uses a loaded value waits for the load-use stall like any other user. Forwarding straight into MEM is not modelled.
- `1-bit` and `2-bit` add a branch target buffer keyed by branch PC (counter and target). Unknown branches are predicted not taken. A correct taken prediction costs nothing. A wrong prediction squashes two instructions.
- `hazardDetection: false` removes the interlock so the pipeline reads stale values. It exists for find-the-bug challenges.
- Not modelled yet: cache misses in the pipeline, exceptions, a limited-size predictor table (the table is unbounded, so there is no aliasing).

## What to cut first, in this order

1. Cinematic 3D intro (step 8). It adds no learning.
2. Weekly mission variety. Ship one mission.
3. Compare view (step 4) falls back to running the same program twice in two tabs.
4. Never cut: the correctness gate (`validateCatalog` with reference solutions), tests that check every lesson number against the engine, the cross-check of the pipeline against the single-cycle CPU.

## Risks

1. **No identity, no retention data.** Without accounts the exit metric (day-7 retention, 30 weekly active learners) cannot be measured. Step 9 ships the stopgap: each tester exports a file and sends it (see `INSTRUMENTATION.md`). Still open: whether accounts come back, or whether Phase 3 closes on local metrics only.
2. **Pipeline content has no second reader.** Check every stall and flush count in the lessons against a textbook diagram or RARS pipeline mode before release, and note the source in `CONTENT_REVIEW.md`.
3. **Model simplifications.** Resolve-in-EX and no store forwarding give higher penalties than some textbooks (which resolve branches in ID). The lab must say so on screen. A student who has seen the other design should not think the lab is wrong.
4. **Solo bandwidth.** Write challenges in batches of five, each with a reference solution and a test.
5. **Hidden cases are visible in the page source.** Same as Phase 2. Acceptable until a leaderboard, certificate or Pro tier exists.