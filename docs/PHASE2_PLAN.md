# Phase 2 plan: challenge engine and first curriculum

Roadmap goal: weeks 11 to 20. A student goes from zero to solving a cache-configuration challenge in one 15 to 20 minute session, with no help from you.

## Where we are

| Step | What | State |
|---|---|---|
| 1 | Challenge runner, hints, progress, validation | Done |
| 2 | Three checkers: predict CPU, find the bug, configure cache | Done |
| 3 | Challenge Arena screen | Done |
| v1.0.0 | First release | Done |
| 4 | Wave 1 content: `predict-cache` checker, goals `maxMisses` and `maxMemWrites`, challenges 2 to 10 and 23 to 25 | Done |
| 5 | Fault library: 4 new CPU faults, find-the-bug challenges 12 to 16 | Done |
| 8 | Lesson format and player | Started: lesson contract and types only |

Not yet done from the roadmap: challenges 18 to 22 (20 of 25 are in the catalog), 8 to 10 lessons, accounts and saved experiments, the prerequisite graph with mastery.

## Remaining steps, in order

Each step ends with `npm test` green and a deploy. Sizes are rough working days for one person.

| Step | What | Size | Needs |
|---|---|---|---|
| 6 | Cache configure wave: challenges 18 to 22 | 3 | engine checks, see below |
| 7 | Progress store: save progress in the browser, resume where you stopped, saved experiments (local) | 4 | none |
| 8 | Lesson format and player, first 4 lessons | 6 | step 4 content |
| 9 | Concept graph, mastery, Academy screen | 5 | steps 4 to 8 |
| 10 | Accounts: Supabase sign-in, sync progress and experiments | 6 | step 7 |
| 11 | Remaining 6 lessons and content review against a textbook or reference simulator | 8 | all content |
| 12 | Exit test with 5 students, fixes | 5 | all |

Total about 47 working days, which is about 9 to 10 weeks. That fits the 10 weeks only if nothing slips. The roadmap rule applies: if the phase overruns by 50%, cut scope, not quality.

## What to cut first, in this order

1. Lessons 9 and 10 (cache policy and cache performance) move to Phase 3. The cache challenges stay.
2. Cloud sync in step 10. Keep sign-in and progress only, drop saved experiments in the cloud.
3. Find-the-bug challenges 15 and 16.
4. Never cut: the correctness gate (`validateCatalog` with reference solutions) and the exit test.

## Decisions to make now

| Decision | Recommendation | Why |
|---|---|---|
| Where answers are checked | In the browser for Phase 2 | Simple. No server cost. See the risk below. |
| Backend | Supabase | Auth, database and row security in one place. You already know it from Metron. |
| Language | English only until Phase 3 | The roadmap lists this as open. Content review is the bottleneck, so do not double it. |
| Lock or recommend | Recommend the next concept, never hard-lock | Students can skip ahead by passing challenges. |
| Challenge authoring | TypeScript files in `src/challenges/` | The type system and `validateCatalog` catch mistakes. A CMS is not worth it yet. |

## Risks

1. **Hidden cases are visible in the page source.** The whole catalog, including hidden inputs and reference answers, ships to the browser. A determined student can read them. For Phase 2 this is acceptable: there is no leaderboard, no XP and no certificate, so cheating only hurts the cheater. Move checking to a server function (Supabase Edge Function running the same engine code) before any Pro tier, certificate or interview feature.
2. **Content errors.** Every challenge has a reference solution that the simulator must accept, and every lesson claim is checked against a textbook. Wrong content costs more than missing content.
3. **Engine gaps.** Some planned challenges need engine features that may not exist yet. They are marked in the catalog. Check each before writing the challenge.
4. **Skipped Phase 1 gate.** The tester session never ran. The Phase 2 exit test below doubles as that evidence. Run it early on the Arena, not at the end.
5. **Solo bandwidth.** Content is the slow part. Write challenges in batches of five, each with its reference solution and a test.
6. **Privacy.** Users in Turkey fall under KVKK. Store the minimum: an email and a progress record. No names are needed. Add a short privacy notice before sign-in goes live, and check the exact legal wording with a qualified person.

## Instrumentation (small, privacy-safe)

Record these events locally first, then in the cloud: first challenge started, first challenge passed, attempts per challenge, hints used, time to first pass, session length. These feed the roadmap metrics: first-session activation and first-challenge completion. Do not track raw time on site.

## Exit test for Phase 2

Five Computer Engineering students who have not seen the project. One 20 minute session each.

- Task: start at the home page and solve the cache challenge, using only the app.
- You do not help. You write down every moment they get stuck.
- Pass: at least 4 of 5 solve it inside 20 minutes without help.
- Also ask: would you come back tomorrow? Yes, maybe or no.
- If fewer than 4 solve it, fix the stuck points before starting Phase 3.

Run two of these sessions after step 6, before you build lessons. That tells you whether the Arena itself is clear.