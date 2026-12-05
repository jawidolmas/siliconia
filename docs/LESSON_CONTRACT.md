# Lesson contract

A lesson teaches one idea in 5 to 20 minutes and ends in a challenge. The simulator decides whether the learner understood, not the lesson.

## Parts

- `Lesson`: title, summary, concepts, prerequisites, estimated minutes, ordered blocks, and the challenges that close it.
- `Block`: `text`, `code`, `predict`, or `lab`. Plain data, no HTML.
- `LessonProgress`: opened and revealed predictions. JSON-serialisable. Saved through the progress store (`saveLesson`), which only ever adds: a revealed prediction never becomes hidden again.

## Rules

1. **Every lesson ends in a challenge.** `challenges` lists at least one id, and every id must exist in the challenge catalog.
2. **Predict before you run.** Every lesson has at least one `predict` block, and a `lab` block never comes before the first one. The answer stays hidden until the learner asks for it.
3. **Lab blocks send, challenges check.** A `lab` block says what to try. Nothing in a lesson is graded except through its challenges.
4. **Concepts share one vocabulary** with challenges. A lesson's challenges should cover its concepts.
5. **Prerequisites form a graph with no cycles.** Every id in `requires` must exist.
6. **Plain text only.** Paragraphs are separated by a blank line. Code goes in `code` blocks. No HTML and no markdown. A `text` block is at most 120 words.
7. **No invented numbers.** Facts, cycle counts and addresses in a lesson must match what the engine produces. A challenge reference solution is the proof.
8. `validateLessons` must return no errors before a lesson ships. It also rejects a challenge that closes two lessons.
9. **Done means passed.** A lesson is done only when every closing challenge has been passed. Reading it, or revealing predictions, never counts.

## Add a lesson

1. Add a `Lesson` to `src/lessons/catalog.ts` and to the `LESSONS` list.
2. Add or reuse challenges it ends in.
3. For every number or result the lesson states, add a check in `src/lessons/lessons.test.ts` that runs it through the CPU or cache engine.
4. Run `npm test`. The lesson catalog test must stay green.

## Where lessons appear

The Academy screen (`src/academy/`) lists the lessons and plays one. Text, code, predict and lab blocks render from the data. A lab block opens the lab. The challenges at the end open in the Arena, on that challenge. A lesson with no unmet prerequisites and not yet done is shown as "Suggested next". Nothing is ever locked.