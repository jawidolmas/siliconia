# Content review checklist (step 11)

Rule from the roadmap: every explanation is checked against a textbook or a reference simulator before release.

Two kinds of claim:

- **Simulator-backed.** Every number, address, register value, hit count and control signal a lesson states is run through the real engines in `src/lessons/lessons.test.ts`. A wrong number fails the build. No review needed.
- **Textbook-backed.** Definitions and design statements that no simulator can prove. These are listed below. Reviewer: compare each with the book, write the page, tick the box, add name and date.

Book: Patterson and Hennessy, Computer Organization and Design, RISC-V Edition. Chapter 2 is instructions and arithmetic. Chapter 4 is the processor. Chapter 5 is the memory hierarchy. A course instructor or a senior student can review.

## Lesson 1: Binary and two's complement (ch. 2)

| Claim | Page | Done |
|---|---|---|
| Same bits read as unsigned or signed give different numbers. Hardware keeps the bits. | | [ ] |
| Negate by flipping every bit and adding 1. The top bit is 1 for every negative number. | | [ ] |
| One adder serves signed and unsigned numbers. | | [ ] |
| slt compares signed, sltu compares unsigned. | | [ ] |

## Lesson 2: The ALU and registers (ch. 2)

| Claim | Page | Done |
|---|---|---|
| x0 always reads 0 and ignores writes. | | [ ] |
| li is a pseudo-instruction for addi with x0. | | [ ] |
| Shift left by n multiplies by 2 to the power n. srl fills with zeros, sra copies the sign bit. | | [ ] |

## Lesson 3: Loads and stores (ch. 2)

| Claim | Page | Done |
|---|---|---|
| Memory is byte-addressed. A word is 4 bytes, so word n is at address 4n. | | [ ] |
| Address of lw and sw is a base register plus a constant offset. | | [ ] |
| A store changes memory only. A load changes a register only. | | [ ] |

## Lesson 4: Control flow (ch. 2)

| Claim | Page | Done |
|---|---|---|
| PC holds the next instruction address and normally adds 4. | | [ ] |
| beq, bne, blt, bge compare two registers. blt and bge are signed. | | [ ] |
| jal writes the address of the next instruction to rd, then jumps. rd = x0 discards it. | | [ ] |
| j is a pseudo-instruction for jal with x0. | | [ ] |

## Lesson 5: The single-cycle datapath (ch. 4)

| Claim | Page | Done |
|---|---|---|
| Single-cycle: one instruction per clock cycle, one in flight. Stage order: fetch, register read, ALU, memory, write back. | | [ ] |
| Datapath carries values. The control unit sets signals from the instruction. | | [ ] |
| Meaning of regWrite, aluSrc, memRead, memWrite, memToReg, branch. | | [ ] |
| This lab's control unit is simplified: aluOp is an operation name, not the 2-bit ALUOp code of the book, and jump is its own signal. State this in the lesson if the reviewer finds it confusing. | | [ ] |

## Lesson 6: Debugging the datapath (ch. 4)

This lesson is method, not textbook content. Reviewer checks only that the stuck-at-0 fault idea is described correctly.

| Claim | Page | Done |
|---|---|---|
| A signal stuck at 0 removes one action. A wrong decision or operation changes what an action does. | | [ ] |

## Lesson 7: Memory hierarchy and locality (ch. 5)

| Claim | Page | Done |
|---|---|---|
| Fast memory is small and costly. Big memory is slow. | | [ ] |
| Temporal and spatial locality, as defined in the lesson. | | [ ] |
| Larger blocks use spatial locality. A block that is too big wastes space and leaves fewer lines at a fixed size. | | [ ] |

## Lesson 8: Cache mapping (ch. 5)

| Claim | Page | Done |
|---|---|---|
| Address splits into tag, index and offset. Field widths follow from block size and number of sets. | | [ ] |
| Direct-mapped: one possible line per block. Blocks with the same index evict each other. | | [ ] |
| n-way set associative: n possible lines in the set. More ways, fewer conflicts, more tag comparisons. | | [ ] |

## Lesson 9: Associativity, replacement and misses (ch. 5)

| Claim | Page | Done |
|---|---|---|
| Compulsory, capacity and conflict misses, with a fully associative cache of the same size as the reference. | | [ ] |
| Fully associative has no conflict misses. More ways remove conflict misses only. | | [ ] |
| Bigger blocks or a bigger cache help with compulsory and capacity misses. Each has a cost. | | [ ] |
| LRU evicts the least recently used line. FIFO evicts the oldest arrival. Random picks any line. | | [ ] |

## Lesson 10: Cache performance and design (ch. 5)

| Claim | Page | Done |
|---|---|---|
| AMAT = hit time + miss rate x miss penalty. | | [ ] |
| More ways can cut misses but cost more work per lookup, so hit time may rise. | | [ ] |
| Write-through writes memory on every write. Write-back marks lines dirty and writes memory on eviction. | | [ ] |
| Write-allocate loads the block on a write miss. No-write-allocate sends the write to memory only. | | [ ] |
| Times are learner assumptions, not measurements of a real chip. | | [ ] |

## Also review

- Every challenge solution text and hint (`CHALLENGE_CATALOG.md`, definition of done, point 6): a person other than the author reads each prompt.
- Reference simulator cross-check for the cache is already in `crosscheck.test.ts`. The CPU has no external reference yet. Run the 10 reference programs through Spike or Venus once and compare registers.
