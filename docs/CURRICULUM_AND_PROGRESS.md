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

Build order: lessons 1, 2, 7 and 8 first. They cover the shortest path to the cache entry challenges that the exit test uses. Lessons 3, 4, 5, 6, 9 and 10 followed in step 11.

## Debugger lessons (Phase 4)

| Lesson | Challenge numbers | Needs lesson |
|---|---|---|
| Pointers and addresses | 31, 37 | Loads and stores |
| Stack and heap | 32, 34, 36, 38 | Pointers and addresses |
| Arrays and their bounds | 35, 39 | Pointers and addresses |
| Linked lists | 33, 40 | Stack and heap |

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

All 10 lessons are built, and each challenge closes exactly one lesson. Prerequisites: 2 needs 1. 3 and 4 need 2. 5 needs 3 and 4. 6 needs 5. 7 needs 3. 8 needs 7. 9 needs 8. 10 needs 9. Lesson 7 requires lesson 3 (loads and stores), following the concept graph below. Textbook review is tracked in `CONTENT_REVIEW.md`.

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
| pipelining | control-signals |
| data-hazards | pipelining, registers |
| forwarding | data-hazards |
| control-hazards | pipelining, branches |
| branch-prediction | control-hazards |
| pointers | memory-access |
| heap | pointers |
| arrays-bounds | pointers |
| linked-lists | heap |

The graph lives in `src/concepts/graph.ts`. `validateGraph` rejects cycles, duplicate ids and unknown prerequisites. Every concept tag used by a challenge or a lesson must exist here, and every concept must have at least one challenge, or it could never be mastered. The test suite runs it against the real catalog.

## Mastery (step 9, done)

Mastery is earned only by answers the simulator checked. It is computed from the saved attempts (`src/concepts/mastery.ts`), never stored.

- A concept is **mastered** when the learner has passed at least 2 different challenges tagged with it. If the concept has both a predict challenge and another type, at least one must be a predict.
- **Thin concepts.** A concept with only one challenge is mastered by passing it. Today these are `locality`, `replacement`, `write-policy`, `amat`, `pipelining` and `branch-prediction`. A test lists them, so writing a second challenge for one of them is a deliberate change.
- **Pass quality**, from the number of checked attempts up to the first pass: 1 is strong, 2 is ok, 3 or more is weak. The solution only unlocks after two attempts and all hints, so every pass made after seeing the solution is weak too.
- Weak passes count, but the concept is marked for review. The passes that count are the strongest ones that satisfy the rules, so a weak pass does not mark a concept that two strong passes already mastered.
- Reading a lesson, revealing a prediction or watching an animation never counts.

The Academy screen shows a dashboard ("Your path"):
- **Suggested next concept**: not mastered, every prerequisite mastered. Concepts already under way come first, then new ones, in graph order. The button opens the lesson that teaches it if it is unopened, otherwise the next challenge not yet passed, preferring a predict challenge while the rule above still needs one.
- **Worth another look**: concepts with a counted weak pass, each with a "Practise again" button for that challenge.
- **All concepts**: state, passes against passes needed, and which prerequisites are still open. It never hard-locks: every button works for every concept.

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

Accounts are deferred to the start of Phase 3. Then a `SupabaseStore` goes behind the same interface. On first sign-in, local data is merged into the account: keep the earliest pass time, sum attempts, never delete.

## Data model for accounts (planned, Phase 3)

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

1. Email sign-in: decided. Local progress only in Phase 2, accounts at the start of Phase 3.
2. Should lessons be written first in English only? Decided: yes.
3. Who can review lesson content against a textbook? A course instructor or a senior student would be ideal.  