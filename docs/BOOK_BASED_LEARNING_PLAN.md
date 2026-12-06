# Book-based learning plan

Status: **future step. Not started.** Start after the Phase 2 exit test, and only if testers say the lessons are hard to follow.

## Goal

Students learn from real books. Siliconia adds what a book cannot: predict, run, get checked by the simulator. AI makes the explanations easier to read. The simulator stays the judge of correctness.

## Pipeline, one chapter at a time

1. Pick a book chapter.
2. Read it from the PDF.
3. Write the lesson in the lesson format (`LESSON_CONTRACT.md`), in original words.
4. Cite the book on the lesson, for example "Read in book: Mano 5th, section 12-3".
5. Every idea gets a prediction, a lab task and a simulator challenge.
6. Tests check every number against the engines.
7. A person reads the lesson once before release.

## Books on hand

| Book | Use | Chapters |
|---|---|---|
| Logic and Computer Design Fundamentals, 5th ed. (Mano) | Main source for hardware lessons | Ch 1 numbers, Ch 3 adders and arithmetic, Ch 6 registers, Ch 7 memory, Ch 8 and 9 datapath and instruction sets, Ch 10 pipelines, Ch 12 memory systems and cache |
| Computer Science: An Overview, 13th ed. (Brookshear) | Gentle intro for the first lessons | Ch 1 data storage, Ch 2 data manipulation |
| C: How to Program, 8th ed. (Deitel) | Later, for a C to assembly lab | Not needed now |
| University Physics | Later, for an electronics basics track | Not needed now |

Rough lesson map, from the tables of contents only. Chapters not yet read in depth. Find exact pages when the work starts.

| Lesson | Book sections |
|---|---|
| 1 Binary and two's complement | Mano Ch 1, Brookshear 1.5 and 1.6 |
| 2 ALU and registers | Mano Ch 3 (adders), Ch 6, Brookshear 2.4 |
| 3 to 5 Loads and stores, control flow, datapath | Mano Ch 8 and 9, Brookshear 2.1 to 2.3 |
| 7 to 10 Memory hierarchy and cache | Mano Ch 12 |
| RAM lab | Mano Ch 7 |

Mano's CPU is not RISC-V. Use Mano for concepts. Use the RISC-V specification for RISC-V details.

## Where AI helps

| Feature | When | How |
|---|---|---|
| Plain-language rewrite of hard sections | At authoring time | Claude writes it, a person checks it |
| New examples with fresh numbers | Phase 3 | The simulator generates them, not AI, so they are always correct |
| "Why was I wrong?" tutor | Phase 3 or later | AI reads the trace and explains the wrong answer. Needs a server key, rate limits and accounts |

## Rules

- Never copy book text or figures into the app. The books are copyrighted. Rewrite and cite.
- The simulator decides correct or wrong. AI only explains.
- Free formal sources, such as the RISC-V specification and university lecture notes, are good for citing and checking. Check each license before reusing any text.
- A Pro tier is planned, so do not reuse content under a non-commercial license.
- University Physics: OpenStax editions differ. Older ones show CC BY 4.0. Current pages show CC BY-NC-SA 4.0. Check the edition before any reuse.

## Pilot

Rebuild lesson 10 (cache performance and design) from Mano Ch 12:

- Add the book reference.
- Rewrite the explanations more simply.
- Add one new challenge, with a reference solution and a test.

If testers find it clearer, repeat for the other lessons, one per week.

## Needs before it starts

- A `readMore` field on `Lesson`: book, section. Small change to `types.ts`, `validate.ts` and the lesson page.
- Phase 2 exit test results.

## Out of scope for now

- AI tutor inside the app.
- Electronics basics track from physics.
- C to assembly lab.
