# Instrumentation, export and import

Phase 3 step 9. The app measures a few things on the learner's own device, so the owner can ask testers how it went with real numbers. Nothing is sent anywhere. The numbers live in the browser, next to the progress. The tests are `src/instrument/instrument.test.ts`, `src/progress/metrics.test.ts` and `src/progress/transfer.test.ts`.

## What is measured

Everything is an event in the progress data (`events`, newest 500 kept). `summarize()` in `src/progress/metrics.ts` turns the events and attempts into numbers.

| Event | Props | Saved when | Used for |
|---|---|---|---|
| `session_start` | none | The app opens | Visits, days you came back |
| `session_end` | `ms` | The page is hidden or closed | Length of a visit |
| `daily_complete` | `day` | Home or the daily loop sees today's loop complete | Daily loops done |
| `mission_complete` | `mission`, `week` | Home sees the week's mission complete | Missions done |
| `mission_step`, `daily_step`, `recall_answered`, `lesson_opened`, `challenge_opened`, `hint_used`, `challenge_passed`, `experiment_saved` | see the code | As before | Steps 1 to 7 |

### Rules

1. **A visit's length is active time.** The clock stops while the page is hidden. One stretch on screen counts for at most 30 minutes, so a tab left open overnight does not look like a long visit (`SessionClock`).
2. **Each `session_end` is the total so far.** A visit is hidden many times. The largest report between one `session_start` and the next is the length of that visit. A visit that never reported has no length, and is left out of the average. A visit under one second is not reported, and neither is a tab switch that adds under five seconds, so the event log does not fill up.
3. **A completion is saved once.** The screen asks `pendingCompletions` which events are missing, saves them, and asks again: the answer is then empty. A day counts as complete only if the learner did at least one step, so a day with nothing to do is not a completion.
4. **A completion is saved when the learner next opens Home or the daily loop that day.** If a loop is finished in the Arena and never seen again that day, it is not saved. The numbers are a floor, not an exact count.
5. **Days you came back** counts local calendar days with a `session_start`. It is the closest thing to retention that can be measured without accounts.
6. **No raw time on site, no page tracking, no identity.** The only lengths are the active length of a visit and the time to a first pass.

## Export and import

On Home, under "Your progress data". The file is `siliconia-progress-YYYY-MM-DD.json`.

```json
{
  "app": "siliconia",
  "format": 1,
  "exportedAt": "2026-12-09T10:00:00.000Z",
  "summary": { "visits": 4, "activeDays": 3, "avgVisitMs": 612000, "challengesStarted": 9,
               "challengesPassed": 7, "msToFirstPass": 840000, "dailyLoopsCompleted": 2, "missionsCompleted": 1 },
  "data": { "version": 1, "attempts": [], "events": [] }
}
```

- **`summary`** is for the person reading the file. It is ignored on import and computed again from `data`. It has no challenge detail.
- **`data`** is the full progress: attempts and what was submitted, hints, drafts, lessons, saved experiments and events. A tester who sends the file is sending all of it.
- **Export reads the store when the button is pressed**, not the copy the screen loaded when it opened, so the file has the latest visit.

### Import

1. The learner picks a file. It is checked before anything changes: size (at most 10 million characters), valid JSON, made by Siliconia, not from a newer format, and holding version 1 progress. The raw saved data is accepted too. A wrong file gives a readable reason.
2. Whatever the file holds is cleaned like data read from browser storage: damaged entries are dropped and the limits are applied (`parseData`).
3. The learner sees how many attempts, lessons and experiments it holds, and must press "Replace my progress". Import **replaces**, it does not merge. Merging attempts, hints and events from two devices has no safe rule, and a clear "replace" is easier to explain. The panel says to export first.
4. If the browser will not save the imported data, the panel says so.

## Collecting from testers

Ask each tester to press Export progress after a week and send the file. Read the `summary` blocks side by side: `activeDays` of 7 or more is a learner who came back. Day-7 retention on a real cohort and 30 weekly active learners still need accounts or enough testers who send a file.

## Not built yet

- Merging an import with existing progress.
- Sending anything automatically. There is no server.
