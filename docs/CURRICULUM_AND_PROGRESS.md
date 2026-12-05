# Curriculum, mastery and accounts

## Lessons (10)

Each lesson has the same shape: a short idea, a prediction before any reveal, a lab experiment, then challenges. Prediction comes first so the learner commits to an answer before seeing it.

| # | Lesson | Challenge numbers (see CHALLENGE_CATALOG.md) | Lab |
|---|---|---|---|
| 1 | Binary and two's complement | 2, 3 | CPU |
| 2 | The ALU and registers | 1, 4, 5 | CPU |
| 3 | Loads and stores | 6, 7 | CPU |
| 4 | Control flow | 8, 9 | CPU |
| 5 | The single-cycle datapath | 10, 11, 12 | CPU |
| 6 | Debugging the datapath | 13, 14, 15, 16 | CPU |
| 7 | Memory hierarchy and locality | 18, 23 | Cache |
| 8 | Cache mapping | 17, 24 | Cache |
| 9 | Associativity, replacement and misses | 20, 21, 25 | Cache |
| 10 | Cache performance and design | 19, 22 | Cache |

Every one of the 25 challenges appears exactly once. Lessons 9 and 10 are the first to cut if the phase overruns.

Build order: lessons 1, 2, 7 and 8 first. They cover the shortest path to the cache entry challenges that the exit test uses.

## Lesson file format (step 8, done)

A lesson is a TypeScript object in `src/lessons/catalog.ts`, validated like a challenge. The full rules are in `LESSON_CONTRACT.md`.

```
Lesson { id, title, summary, concepts[], requires[], minutes, blocks: Block[], challenges[] }
Block = text { body }                      // at most 120 words, plain text
      | code { body, caption? }            // shown, never run
      | predict { question, answer }       // answer hidden until the learner asks
      | lab { lab, task }                  // sends the learner to a lab
```

`validateLessons` checks: every challenge id exists and closes only one lesson, every concept is covered by a closing challenge, every lesson has a predict block and no lab block before it, prerequisites exist and have no cycle, text is plain and short. The lessons test also runs every number a lesson states through the real engines. Lesson text is still checked against a textbook before release (step 11): the file names the chapters to use, and the page goes next to each claim when it is checked.

Built so far: lessons 1, 2, 7 and 8. Lesson 7 has no prerequisite yet. When lesson 3 (loads and stores) exists, it becomes a prerequisite of lesson 7, following the concept graph below.

## Concept graph

Arrows point from a prerequisite to the concept that needs it.

| Concept | Needs |
|---|---|
| binary-representation | none |
| twos-complement | binary-representation |
| registers | binary-representation |
| alu | twos-complement, registers |
| memory-access | alu, registers |
| branches | alu, registers |
| control-signals | memory-access, branches |
| debugging | control-signals |
| locality | memory-access |
| cache-mapping | locality, binary-representation |
| associativity | cache-mapping |
| replacement | associativity |
| miss-types | associativity |
| write-policy | cache-mapping |
| amat | miss-types, locality |

`validateGraph` rejects cycles and unknown concepts. Every concept tag used by a challenge must exist here. The catalog tags today (`registers`, `alu`, `branches`, `control-signals`, `debugging`, `cache-mapping`, `associativity`) all do.

## Mastery

Mastery is earned only by answers the simulator checked.

- A concept is **mastered** when the learner has passed at least 2 different challenges tagged with it. If the concept has both a predict challenge and another type, at least one must be a predict.
- A pass on the first attempt counts as strong. Three or more attempts, or a pass after the solution was shown, counts as weak. Weak passes count, but the concept is marked for review.
- Reading a lesson or watching an animation never counts.
- The dashboard recommends the next concept whose prerequisites are mastered. It never hard-locks. A learner can open any challenge.

## Saving progress (step 7, done)

The screens never touch browser storage. They talk to a `ProgressStore` (`src/progress/types.ts`):

```
interface ProgressStore {
  persistent?: boolean
  load(): Promise<ProgressData>
  saveAttempt(a: AttemptInput): Promise<void>        // the store stamps the time
  saveHints(challengeId, revealed): Promise<void>
  saveDraft(challengeId, values): Promise<void>      // half-typed answers
  setLastChallenge(challengeId | null): Promise<void> // "continue where you stopped"
  saveExperiment(e): Promise<void>                    // upsert by id, 20 at most
  deleteExperiment(id): Promise<void>
  listExperiments(): Promise<Experiment[]>
  recordEvent(name, props?): Promise<void>            // privacy-safe instrumentation
  clear(): Promise<void>
}
```

Progress is computed from the saved attempts (`progressFor`), never stored on its own. `LocalStore` keeps everything in the browser under one key, reads storage fresh on every operation so two tabs do not overwrite each other, throws away anything damaged or from another version, and falls back to memory (with `persistent = false`) when the browser refuses to save. Saved experiment configs are checked against the lab's default config before loading (`sanitizeConfig`).

Events recorded locally: `session_start`, `challenge_opened`, `hint_used`, `challenge_passed`, `experiment_saved`. `summarize()` turns them and the attempts into the activation numbers (challenges opened and passed, time to first pass, visits, latest visit length). The Arena shows them under "Session summary". Nothing leaves the browser.

Step 10 adds `SupabaseStore` behind the same interface. On first sign-in, local data is merged into the account: keep the earliest pass time, sum attempts, never delete.

## Data model for accounts (step 10)

Supabase with Postgres. Row-level security on every table: a row is readable and writable only when `user_id = auth.uid()`.

| Table | Columns | Notes |
|---|---|---|
| attempts | id, user_id, challenge_id, submission (json), passed, public_passed, hidden_passed, hints_used, created_at | One row per submit. Never updated. |
| experiments | id, user_id, lab, name, config (json), created_at, updated_at | Config is the lab's own config object, so a reload reproduces the run. |
| events | id, user_id, name, props (json), created_at | The instrumentation events from the plan. |

Progress and mastery are computed from `attempts`, not stored. This keeps one source of truth and lets the mastery rule change without migrations.

Sign-in: email magic link first. Add Google later if students ask. No names, no profile photos, no friend lists.

Safety: validate `submission` size (4 KB limit) in a database check. Rate limit inserts. Never run code from a submission: all submissions are data parsed by a checker.

Account deletion: one button that deletes all rows for the user. Write and test this before launch.

## Saved experiments

A saved experiment is a lab config plus a name. Loading it opens the lab with that config. This works because every lab already takes its whole state from a config object and an event log, so no extra state is needed. Limit: 20 per user.

## Open questions for you

1. Do you want email sign-in in Phase 2, or only local progress until Phase 3? Dropping sign-in saves about 6 days.
2. Should lessons be written first in English only? Recommended: yes.
3. Who can review lesson content against a textbook? A course instructor or a senior student would be ideal.