# Daily loop contract

Phase 3 step 6. Five short steps, 19 minutes: recall (2), discover (5), experiment (5), challenge (5), explain (2). The screen is `src/daily/DailyLoop.tsx`. All logic is pure and tested in `src/daily/daily.test.ts`. The weekly mission and the home screen (step 7) are in `WEEKLY_MISSION.md`.

## Rules

1. **Advice only.** Nothing is locked. Every step can be skipped. A step with nothing to offer says so.
2. **The plan is a pure function** of saved progress and the local day (`buildDailyPlan`). It is the same all day. After the learner answers the recall, the same concept and example stay on screen.
3. **Answers come from the engines.** A fresh example has random, seeded numbers, and its answer is produced by running the CPU, cache or pipeline engine (`examples.ts`). No answer is worked out by hand in the generator. Tests cross-check each generator against the model's rules.
4. **Nothing new is stored.** Steps are read from saved attempts and events: `recall_answered` (conceptId, correct, day, due), `daily_step` (step, day, and chars for explain), `lesson_opened`. The explanation the learner writes is never saved.
5. **Done means done today.** Discover: a lesson was opened today. Experiment: the lab was opened from the loop. Challenge: a challenge was passed today. Recall: the example was answered today. Explain: the learner compared with the reference explanation.

## Spaced revision (`schedule.ts`)

- A concept starts aging at the first pass of one of its challenges.
- Intervals in days: 1, 3, 7, 14, 30. A strong first pass starts at the second interval, a weak one (three or more attempts) at the first.
- A correct recall moves one interval up. A wrong recall goes back to the first.
- Due concepts are listed most overdue first. If nothing is due, the recall step is extra practice on a learned concept, marked as such.

## Concepts without a fresh-example generator

`control-signals`, `debugging`, `write-policy`, `amat`. They are never picked for recall. A test names them, so adding a generator is a deliberate change.

## Not built yet

- Daily loop completion in the local metrics, and export and import of progress (step 9).
- Streaks. They are not part of the roadmap and are left out on purpose.
