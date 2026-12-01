# Lesson contract

A lesson teaches one idea in 5 to 20 minutes and ends in a challenge. The simulator decides whether the learner understood, not the lesson.

## Parts

- `Lesson`: title, summary, concepts, prerequisites, estimated minutes, ordered blocks, and the challenges that close it.
- `Block`: `text`, `code`, `predict`, or `lab`. Plain data, no HTML.
- `LessonProgress`: opened and revealed predictions. JSON-serialisable.

## Rules

1. **Every lesson ends in a challenge.** `challenges` lists at least one id, and every id must exist in the challenge catalog.
2. **Predict before you run.** Where a lesson shows a result, it first asks for a `predict` block. The answer stays hidden until the learner asks for it.
3. **Lab blocks send, challenges check.** A `lab` block says what to try. Nothing in a lesson is graded except through its challenges.
4. **Concepts share one vocabulary** with challenges. A lesson's challenges should cover its concepts.
5. **Prerequisites form a graph with no cycles.** Every id in `requires` must exist.
6. **Plain text only.** Paragraphs are separated by a blank line. Code goes in `code` blocks.
7. **No invented numbers.** Facts, cycle counts and addresses in a lesson must match what the engine produces. A challenge reference solution is the proof.
8. `validateLessons` must return no errors before a lesson ships.

## Add a lesson

1. Add a `Lesson` to `src/lessons/catalog.ts`.
2. Add or reuse challenges it ends in.
3. Run `npm test`. The lesson catalog test must stay green.
