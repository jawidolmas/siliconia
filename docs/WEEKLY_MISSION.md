# Weekly mission and home screen contract

Phase 3 step 7. The home screen is `src/home/Home.tsx`. It shows three actions, the weekly mission and today's loop. All logic is pure and tested: `src/mission/mission.test.ts` and `src/home/home.test.ts`.

## Home screen

The first screen after the landing page. Nothing is locked, and every other screen is one click away in the menu.

| Action | What it opens | How it is picked (`src/home/actions.ts`) |
|---|---|---|
| Continue learning | A lesson | The lesson opened most recently that is not finished. If none, the lesson for the suggested concept, else the first lesson not opened. `null` when every lesson is opened and finished. |
| Enter the lab | A lab | The lab block of that lesson. If none, the lab of the challenge opened last. If none, the CPU lab. Always present. |
| Solve a challenge | A challenge | The challenge opened last, if not passed. Else the next one for the suggested concept (a predict challenge first while mastery still needs one). Else a weak pass to practise again. Else any challenge not yet passed. `null` when everything is passed. |

The lesson's own lab task is written for the lesson page ("the program above"), so the card does not repeat it.

## Weekly mission

A mission is a short story with a few steps. Each step is a lab visit or a challenge that already exists in the catalog. A mission adds no challenges, so the correctness gate and the reference-answer tests cover it. A test proves that the reference answer of every mission challenge passes, so a mission can always be finished.

### Rules

1. **Advice only.** Steps can be done in any order, or not at all. The first step not done is marked as the current one.
2. **A week runs Monday to Sunday**, in local time, and is named by its Monday (`2026-12-07`). The plan is a pure function of saved progress and the date (`buildMissionPlan`), and every day of one week gives the same plan, apart from the days left.
3. **Done means done this week.** A challenge step is done when the challenge was passed since Monday 00:00. A pass from an earlier week does not count, and the step says "passed in an earlier week" so the learner knows why it is open again. The lab step is done when the lab was opened from the mission this week.
4. **Rotation.** `pickMission` takes `missions[weekIndex % missions.length]`. With one mission, it is the same mission every week.
5. **Two events are stored.** `mission_step` (mission, week, step) is saved when the learner opens the lab from the mission. `mission_complete` (mission, week) is saved once, when Home sees every step done. Challenge steps are read from saved attempts, and whether the mission is complete is still worked out from them. The completion event only feeds the metrics (`INSTRUMENTATION.md`).

### The first mission: Fix a broken pipeline

Lab: pipeline. Four steps.

| Step | Kind | What |
|---|---|---|
| See the damage | Lab | Run the sample with forwarding on, then off. Count the stall bubbles. Turn hazard detection off and watch what the machine computes. |
| Measure the damage | Challenge | `predict-pipeline-dependency-chain` |
| Diagnose the broken machine | Challenge | `find-bug-pipeline-forwarding` |
| Choose the repair | Challenge | `pipeline-pick-branch-policy` |

The lab step is not checked. Reading a lab cannot be verified, so it counts when it is opened, like the experiment step of the daily loop.

## Adding a mission

Add an object to `MISSIONS` in `src/mission/missions.ts`. Use challenges that exist in `CATALOG`. The tests check that ids are unique, that every challenge exists and that every reference answer passes. Do not add a mission without learners to ask first: variety is the first thing to cut.

## Not built yet

- More than one mission, and a mission that is chosen from what the learner has not yet mastered.
