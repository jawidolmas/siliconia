# Content review checklist (step 11)

Rule from the roadmap: every explanation is checked against a textbook or a reference simulator before release.

Two kinds of claim:

- **Simulator-backed.** Every number, address, register value, hit count and control signal a lesson states is run through the real engines in `src/lessons/lessons.test.ts`. A wrong number fails the build. No review needed.
- **Textbook-backed.** Definitions and design statements that no simulator can prove. These are listed below. Reviewer: compare each with the book, write the page, tick the box, add name and date.

Book: Patterson and Hennessy, Computer Organization and Design, RISC-V Edition. Chapter 2 is instructions and arithmetic. Chapter 4 is the processor. Chapter 5 is the memory hierarchy. A course instructor or a senior student can review.

## Lesson 1: Binary and two's complement (ch. 2)

| Claim | Page | Done |
|---|---|---|
| Same bits read as unsigned or signed give different numbers. Hardware keeps the bits. | RARS run; ISA has no addu (RARS rejects it); lecture notes | [x] |
| Negate by flipping every bit and adding 1. The top bit is 1 for every negative number. | RARS run; ISA has no addu (RARS rejects it); lecture notes | [x] |
| One adder serves signed and unsigned numbers. | RARS run; ISA has no addu (RARS rejects it); lecture notes | [x] |
| slt compares signed, sltu compares unsigned. | RARS run; ISA has no addu (RARS rejects it); lecture notes | [x] |

## Lesson 2: The ALU and registers (ch. 2)

| Claim | Page | Done |
|---|---|---|
| x0 always reads 0 and ignores writes. | RARS run (x0, li, slli, srli, srai); RARS code dump | [x] |
| li is a pseudo-instruction for addi with x0. | RARS run (x0, li, slli, srli, srai); RARS code dump | [x] |
| Shift left by n multiplies by 2 to the power n. srl fills with zeros, sra copies the sign bit. | RARS run (x0, li, slli, srli, srai); RARS code dump | [x] |

## Lesson 3: Loads and stores (ch. 2)

| Claim | Page | Done |
|---|---|---|
| Memory is byte-addressed. A word is 4 bytes, so word n is at address 4n. | RARS run (word 2 at address 8, lw, sw, lb) | [x] |
| Address of lw and sw is a base register plus a constant offset. | RARS run (word 2 at address 8, lw, sw, lb) | [x] |
| A store changes memory only. A load changes a register only. | RARS run (word 2 at address 8, lw, sw, lb) | [x] |

## Lesson 4: Control flow (ch. 2)

| Claim | Page | Done |
|---|---|---|
| PC holds the next instruction address and normally adds 4. | RARS run (blt, bltu, jal link, j); RARS code dump | [x] |
| beq, bne, blt, bge compare two registers. blt and bge are signed. | RARS run (blt, bltu, jal link, j); RARS code dump | [x] |
| jal writes the address of the next instruction to rd, then jumps. rd = x0 discards it. | RARS run (blt, bltu, jal link, j); RARS code dump | [x] |
| j is a pseudo-instruction for jal with x0. | RARS run (blt, bltu, jal link, j); RARS code dump | [x] |

## Lesson 5: The single-cycle datapath (ch. 4)

| Claim | Page | Done |
|---|---|---|
| Single-cycle: one instruction per clock cycle, one in flight. Stage order: fetch, register read, ALU, memory, write back. | Cambridge Micro 19, KCL Hardware Design L4, Princeton COS375 L8, Pitt CS1541, UMBC L12 | [x] |
| Datapath carries values. The control unit sets signals from the instruction. | Cambridge Micro 19, KCL Hardware Design L4, Princeton COS375 L8, Pitt CS1541, UMBC L12 | [x] |
| Meaning of regWrite, aluSrc, memRead, memWrite, memToReg, branch. | Cambridge Micro 19, KCL Hardware Design L4, Princeton COS375 L8, Pitt CS1541, UMBC L12 | [x] |
| This lab's control unit is simplified: aluOp is an operation name, not the 2-bit ALUOp code of the book, and jump is its own signal. State this in the lesson if the reviewer finds it confusing. | Cambridge Micro 19, KCL Hardware Design L4, Princeton COS375 L8, Pitt CS1541, UMBC L12 | [x] |

## Lesson 6: Debugging the datapath (ch. 4)

This lesson is method, not textbook content. Reviewer checks only that the stuck-at-0 fault idea is described correctly.

| Claim | Page | Done |
|---|---|---|
| A signal stuck at 0 removes one action. A wrong decision or operation changes what an action does. | | [ ] |

## Lesson 7: Memory hierarchy and locality (ch. 5)

| Claim | Page | Done |
|---|---|---|
| Fast memory is small and costly. Big memory is slow. | UW CSE378 L22, CMU 15-213, Princeton COS217, CSU cs270 | [x] |
| Temporal and spatial locality, as defined in the lesson. | UW CSE378 L22, CMU 15-213, Princeton COS217, CSU cs270 | [x] |
| Larger blocks use spatial locality. A block that is too big wastes space and leaves fewer lines at a fixed size. | UW CSE378 L22, CMU 15-213, Princeton COS217, CSU cs270 | [x] |

## Lesson 8: Cache mapping (ch. 5)

| Claim | Page | Done |
|---|---|---|
| Address splits into tag, index and offset. Field widths follow from block size and number of sets. | Cornell ECE2300 L22, Berkeley CS61C L16, UW CSE351 L18, Penn ECE252 L13 | [x] |
| Direct-mapped: one possible line per block. Blocks with the same index evict each other. | Cornell ECE2300 L22, Berkeley CS61C L16, UW CSE351 L18, Penn ECE252 L13 | [x] |
| n-way set associative: n possible lines in the set. More ways, fewer conflicts, more tag comparisons. | Cornell ECE2300 L22, Berkeley CS61C L16, UW CSE351 L18, Penn ECE252 L13 | [x] |

## Lesson 9: Associativity, replacement and misses (ch. 5)

| Claim | Page | Done |
|---|---|---|
| Compulsory, capacity and conflict misses, with a fully associative cache of the same size as the reference. | Princeton COS375 L16, UCSD CSE240, Imperial ACA, Penn ECE552 L13, Cornell CS3410 | [x] |
| Fully associative has no conflict misses. More ways remove conflict misses only. | Princeton COS375 L16, UCSD CSE240, Imperial ACA, Penn ECE552 L13, Cornell CS3410 | [x] |
| Bigger blocks help compulsory misses, a bigger cache helps capacity misses. Each has a cost. (Reworded 2026-12-06: sources disagree on blocks and capacity misses, so the lesson now says which fix helps which miss.) | Princeton COS375 L16, UCSD CSE240, Imperial ACA, Penn ECE552 L13, Cornell CS3410 | [x] |
| LRU evicts the least recently used line. FIFO evicts the oldest arrival. Random picks any line. | Princeton COS375 L16, UCSD CSE240, Imperial ACA, Penn ECE552 L13, Cornell CS3410 | [x] |

## Lesson 10: Cache performance and design (ch. 5)

| Claim | Page | Done |
|---|---|---|
| AMAT = hit time + miss rate x miss penalty. | Penn ECE252 L13, Cornell ECE2300 L22, Pomona CS105, Berkeley CS61C L16, UW CSE351 L18 | [x] |
| More ways can cut misses but cost more work per lookup, so hit time may rise. | Penn ECE252 L13, Cornell ECE2300 L22, Pomona CS105, Berkeley CS61C L16, UW CSE351 L18 | [x] |
| Write-through writes memory on every write. Write-back marks lines dirty and writes memory on eviction. | Penn ECE252 L13, Cornell ECE2300 L22, Pomona CS105, Berkeley CS61C L16, UW CSE351 L18 | [x] |
| Write-allocate loads the block on a write miss. No-write-allocate sends the write to memory only. | Penn ECE252 L13, Cornell ECE2300 L22, Pomona CS105, Berkeley CS61C L16, UW CSE351 L18 | [x] |
| Times are learner assumptions, not measurements of a real chip. | Penn ECE252 L13, Cornell ECE2300 L22, Pomona CS105, Berkeley CS61C L16, UW CSE351 L18 | [x] |

## Also review

- Every challenge solution text and hint (`CHALLENGE_CATALOG.md`, definition of done, point 6): a person other than the author reads each prompt.
- Reference simulator cross-check for the cache is already in `crosscheck.test.ts`. The CPU has no external reference yet. Run the 10 reference programs through Spike or Venus once and compare registers.

## Review log, 2026-12-06 (no human reviewer, no textbook)

Method: no instructor or senior student was available, and the book was not used. Every claim was checked against open university lecture notes, and every CPU claim against RARS 1.6. This is weaker than the book. Pages are not recorded; the source column names the notes instead. Repeat against the book when a reviewer is available.

**RARS (reference simulator for the CPU).** All 10 reference programs in `src/labs/cpu/programs.ts` give the same final registers and memory in RARS (`scripts/rars_crosscheck.py`). Two expected differences, both explained:
- RARS presets x2 (sp) to 0x2ffc, and its text starts at 0x3000 in the compact-data-at-zero layout. `lui-jal` therefore shows x2 = 0x2ffc (x2 is never written, which also proves jal skipped the `addi x2`) and x5 = 0x300c instead of 0xc. The link value is the next instruction's address in both: base + 0xc.
- Micro-tests for lessons 1 to 4 (slt vs sltu, flip-and-add-1, x0 ignores writes, srai vs srli, slli, byte addressing, lw/sw/lb, blt vs bltu, jal link, j, li expansion) all behave as the lessons state. `li` assembles to addi with x0 and `j` to jal with x0. RARS has no addu.
- Note: RARS expands `mv` to `add rd, x0, rs`; the RISC-V spec says `addi rd, rs, 0`. The lessons do not make a claim about it.

**Lecture notes.** Lessons 5, 7, 8, 9 and 10 are supported by the sources named in each row. Open points:
- Lesson 6 (stuck-at-0 fault description) was not checked against an external source. It is method, not textbook content.
- Lesson 5 table shows `aluOp` as an operation name. Lecture notes use the 2-bit ALUOp code and a separate ALU control. The lesson says "this lab's control unit", so it is not wrong, but a learner who then reads a book will see a difference.
- Lesson 9 wording was fixed (see its row).
- Not covered by this review: challenge prompts and hints need a reader other than the author (checklist below).

## Pipeline lessons (Phase 3 step 5), not yet reviewed

Every number in lessons 11 and 12 is pinned to the pipeline engine in `lessons.test.ts`. No external source has been checked yet. Before release, compare each claim with a textbook pipeline diagram or RARS pipeline mode and record the source here.

| Claim | Source | Checked |
|---|---|---|
| Five stages IF, ID, EX, MEM, WB. N independent instructions take N + 4 cycles. | | [ ] |
| A dependent instruction waits in ID without forwarding. Distance 1 costs 2 stalls in this lab's model. | | [ ] |
| Forwarding from EX/MEM and MEM/WB removes ALU-to-ALU stalls. | | [ ] |
| A load followed by its user stalls 1 cycle even with forwarding (load-use stall). | | [ ] |
| Model note: branches resolve in EX and a store does not get forwarding into MEM. Some textbooks resolve branches in ID, so their penalties are smaller. | | [ ] |
| The stall policy costs 2 cycles per branch. Predict not taken costs 0 when right and 2 when wrong. | | [ ] |
| A 1-bit predictor remembers the last outcome. A 2-bit counter needs two surprises to change its mind. A never-seen branch is predicted not taken. | | [ ] |
