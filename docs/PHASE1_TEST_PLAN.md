# Phase 1 tester session plan

Question: do students predict outcomes better after interacting with a lab than after a static explanation? Do they ask to continue?

Model labels shown to testers: CPU = cycle-accurate, Cache = functional, RAM = conceptual.

## Participants
10 to 16 Computer Engineering students. Split into 4 groups (2 to 4 each). Record year and prior course (digital logic, computer organization) only. No names in results.

## Design
Each tester does CPU and cache twice: once after a static explanation, once after the interactive lab. Different question forms each time, so answers cannot be reused. Order and form assignment rotate across groups.

| Group | Round 1 | Round 2 |
|---|---|---|
| 1 | Static + Form A | Lab + Form B |
| 2 | Static + Form B | Lab + Form A |
| 3 | Lab + Form A | Static + Form B |
| 4 | Lab + Form B | Static + Form A |

Each round: 5 minutes of material, then closed-lab prediction questions on paper (no simulator), 6 minutes. Then, after the last round, testers may open the lab and check their own answers.

Static material: one page per topic (CPU datapath description with a worked example; cache address split and hit/miss rules with a worked example). Same facts as the lab. No simulation, no animation. Prepare before the session.

## Questions and answers (all verified by the simulator)

### CPU
Form A program:
```
li x1, 5
li x2, 3
add x3, x1, x2
sub x4, x1, x2
slt x5, x2, x1
```
- A1. Final x3, x4, x5. Answer: 8, 2, 1.
- A2. Same program with fault `regWrite stuck low`. Which registers hold non-zero values? Answer: none.

Form B program:
```
li x1, 6
li x2, 4
and x3, x1, x2
or x4, x1, x2
sltu x5, x1, x2
```
- B1. Final x3, x4, x5. Answer: 4, 6, 0.
- B2. Same program with fault `aluSrc stuck low`. What is x1 after the first instruction? Answer: 0 (the ALU adds register x6, which is 0, instead of the immediate).

### Cache
Config for all cache questions unless stated: 16-bit addresses, 16-byte blocks, LRU, hit time 1, miss penalty 100.

Form A
- A3. Direct-mapped, 64 B. Reads 0x00, 0x80, 0x00, 0x60, 0x80. Hits? Misses? Answer: 0 hits, 5 misses (3 compulsory, 2 conflict).
- A4. Fully associative, 32 B (2 lines). Reads 0x00, 0x10, 0x00, 0x20, 0x10. Hits? Answer: 1 hit, 4 misses (3 compulsory, 1 capacity).
- A5. 2-way, 64 B. Reads 0x00, 0x20, 0x40, 0x00, 0x20, 0x40. Hits? Answer: 0 hits, 6 misses. Why no hits, though 3 blocks fit in a 4-line cache? Answer: all three blocks map to the same set of 2 ways.

Form B
- B3. Direct-mapped, 64 B. Reads 0x00, 0x04, 0x40, 0x00, 0x44. Hits? Answer: 1 hit, 4 misses (2 compulsory, 2 conflict).
- B4. Same trace, 2-way 64 B. Hits? Answer: 3 hits, 2 misses (both compulsory).
- B5. Direct-mapped, 128 B. Reads 0x0000, 0x0080 three times each, alternating. Hits? Answer: 0 hits, 6 misses. With 2 ways instead? Answer: 4 hits, 2 misses.

Score: 1 point per correct final value. Partial credit not given. Record per tester, per round, per condition.

## Measures
1. Score by condition (lab vs static), paired per tester.
2. "Would you keep using this?" asked right after the last round. Yes / maybe / no, plus one sentence why.
3. Observed: did the tester press step-back, edit the program or trace, inject a fault, without being told.
4. Stuck points: any moment the tester asked for help. Write what they were doing.

## Decision rule
- Lab scores higher than static for most testers and most say yes: proceed to Phase 2.
- Lab scores equal or lower: fix the labs first. Look at stuck points before adding features.
- Fewer than half say yes or maybe: stop and rework before building more.

## Log template
| Tester | Group | Year | CPU static | CPU lab | Cache static | Cache lab | Keep using | Stuck points |
|---|---|---|---|---|---|---|---|---|
