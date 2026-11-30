# Challenge contract

A simulator decides every answer. No multiple choice.

## Parts

- `Challenge`: prompt, cases, hints, editorial solution, and a `reference` submission that is known to be correct.
- `Checker`: one per challenge type. It parses the learner's submission, runs the engine, and reports an `Outcome`.
- `evaluate(challenge, submission, checkers)`: runs every case and returns a `Verdict`.
- `Progress`: attempts, hints used, passed. JSON-serialisable.

## Rules

1. **Hidden cases** report pass or fail only. No expected value, no actual value, no trace.
2. **Public cases** show what the checker chooses to reveal. A failed public case also shows an engine trace, capped at 40 lines.
3. A challenge passes only if every case passes. A challenge with no cases never passes.
4. A submission that cannot be parsed returns an error and runs nothing. It does not count as an attempt.
5. A checker that throws becomes a failed case with the message as a note.
6. Hints are revealed in order, one at a time. The solution unlocks after a pass, or after all hints plus two attempts.
7. `validateCatalog` must return no errors before a challenge ships. It runs each challenge's `reference` and requires it to pass. This is the correctness gate for content.

## Add a challenge type

1. Write a `Checker` in `src/challenges/types/<name>.ts` that runs the lab's engine.
2. Register it in the checker registry.
3. Add challenges that use it, each with a `reference` solution.
4. Run `npm test`. The catalog test must stay green.
