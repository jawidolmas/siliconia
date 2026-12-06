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
| 6 | Cache configure wave: challenges 18 to 22, `write` and `allocate` choosable in configure-cache | Done |
| 7 | Progress store: save and resume in the browser, saved lab experiments, local instrumentation | Done |
| 8 | Lesson format and player, first 4 lessons (1, 2, 7, 8), Academy screen | Done |
| 9 | Concept graph, mastery rules, dashboard on the Academy screen | Done |
| 10 | Accounts: Supabase sign-in, sync | **Deferred to Phase 3** (decision below) |
| 11 | Remaining 6 lessons (3, 4, 5, 6, 9, 10) | Done. Every number checked by tests. Claims reviewed against lecture notes and RARS, not the textbook (see `CONTENT_REVIEW.md`) |
| 12 | Exit test with 5 students | **Not run.** No testers available. Phase closed without it (decision below) |

All 10 lessons exist and all 25 challenges close exactly one lesson. Not yet done from the roadmap: accounts (moved to Phase 3).

## Remaining steps, in order

Each step ends with `npm test` green and a deploy. Sizes are rough working days for one person.

| Step | What | Size | Needs |
|---|---|---|---|
| 11 | Content review of all 10 lessons against a textbook or reference simulator (checklist in `CONTENT_REVIEW.md`) | 3 | lessons written |
| 12 | Exit test with 5 students, fixes | 5 | all |

Step 10 (accounts, about 6 days) moved to the start of Phase 3. Total for the phase is about 41 working days. The roadmap rule applies: if the phase overruns by 50%, cut scope, not quality.

## What to cut first, in this order

1. Lessons 9 and 10 (associativity and cache performance). If their review is not finished, keep them out of the release. The cache challenges stay.
2. Find-the-bug challenges 15 and 16.
3. Never cut: the correctness gate (`validateCatalog` with reference solutions), the lesson number checks and the exit test.

## Decisions to make now

| Decision | Recommendation | Why |
|---|---|---|
| Where answers are checked | In the browser for Phase 2 | Simple. No server cost. See the risk below. |
| Accounts | **Later, at the start of Phase 3.** Progress stays in the browser for now. | Nothing needs identity yet: no leaderboard, no XP, no certificate. `ProgressStore` already hides storage, so a Supabase store drops in later without touching the screens. Accounts bring database, row security, sync merge and a KVKK notice. Not worth it before the exit test. |
| Backend | Supabase, when accounts start | Auth, database and row security in one place. You already know it from Metron. |
| Language | English only until Phase 3 | The roadmap lists this as open. Content review is the bottleneck, so do not double it. |
| Lock or recommend | Recommend the next concept, never hard-lock | Students can skip ahead by passing challenges. |
| Challenge authoring | TypeScript files in `src/challenges/` | The type system and `validateCatalog` catch mistakes. A CMS is not worth it yet. |

## Risks

1. **Hidden cases are visible in the page source.** The whole catalog, including hidden inputs and reference answers, ships to the browser. A determined student can read them. For Phase 2 this is acceptable: there is no leaderboard, no XP and no certificate, so cheating only hurts the cheater. Move checking to a server function (Supabase Edge Function running the same engine code) before any Pro tier, certificate or interview feature.
2. **Content errors.** Every challenge has a reference solution that the simulator must accept, and every lesson claim is checked against a textbook. Wrong content costs more than missing content.
3. **Engine gaps.** Some planned challenges need engine features that may not exist yet. They are marked in the catalog. Check each before writing the challenge.
4. **Skipped Phase 1 gate.** The tester session never ran. The Phase 2 exit test below doubles as that evidence. Run it early on the Arena, not at the end.
5. **Solo bandwidth.** Content is the slow part. Write challenges in batches of five, each with its reference solution and a test.
6. **Privacy.** Nothing leaves the browser in Phase 2. When accounts start, users in Turkey fall under KVKK. Store the minimum: an email and a progress record. No names are needed. Add a short privacy notice before sign-in goes live, and check the exact legal wording with a qualified person.
7. **No accounts in Phase 2.** Progress is lost if the browser data is cleared, and it does not follow the learner to another device. Testers use one browser, so this does not block the exit test. Day-7 retention on real users needs identity, so accounts come first in Phase 3. A small JSON export and import is a possible stopgap, about 1 day, not scheduled.

## Instrumentation (small, privacy-safe)

Record these events locally in Phase 2. Sending them to the cloud comes with accounts in Phase 3: first challenge started, first challenge passed, attempts per challenge, hints used, time to first pass, session length. These feed the roadmap metrics: first-session activation and first-challenge completion. Do not track raw time on site.

## Exit test for Phase 2

Five Computer Engineering students who have not seen the project. One 20 minute session each.

- Task: start at the home page and solve the cache challenge, using only the app.
- You do not help. You write down every moment they get stuck.
- Pass: at least 4 of 5 solve it inside 20 minutes without help.
- Also ask: would you come back tomorrow? Yes, maybe or no.
- If fewer than 4 solve it, fix the stuck points before starting Phase 3.

Run two of these sessions after step 6, before you build lessons. That tells you whether the Arena itself is clear.
## Phase 2 closing note (2026-12-06)

Phase 2 is closed without the exit test and without a human reviewer. What replaced them, and what is still open:

- Content review: done against open lecture notes and RARS. Weaker than the book. Lesson 6 and all challenge prompts and hints still have no second reader.
- CPU reference check: done. All 10 reference programs match RARS.
- Exit test (4 of 5 students solve the cache challenge in 20 minutes): **not run.** This is also the evidence the skipped Phase 1 tester session was meant to give. Run it at the start of Phase 3, before building accounts. If fewer than 4 of 5 solve it, fix the stuck points first.
- Accounts: moved to Phase 3, as decided earlier.
