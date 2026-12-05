import type { Lesson } from "./types";

/**
 * Lessons 1, 2, 7 and 8 of the ten in docs/CURRICULUM_AND_PROGRESS.md: the shortest path to the cache entry challenges.
 * Every number in a lesson is checked against the simulators in lessons.test.ts.
 * Review before release (step 11): compare each claim with Patterson and Hennessy, Computer Organization and Design,
 * RISC-V Edition. Chapter 2 covers signed and unsigned numbers and the arithmetic instructions. Chapter 5 covers
 * locality, the basics of caches and associativity. Add the page next to each claim when it is checked.
 */

const binaryTwosComplement: Lesson = {
  id: "binary-twos-complement",
  title: "Binary and two's complement",
  summary: "How 32 bits hold negative numbers, and what happens when a result does not fit.",
  concepts: ["binary-representation", "twos-complement"],
  requires: [],
  minutes: 12,
  blocks: [
    {
      kind: "text",
      body: "A register holds 32 bits. Read as an unsigned number, those bits give 0 up to 4294967295. Read as a signed number, the very same bits give -2147483648 up to 2147483647.\n\nThe hardware never changes the bits. Only the way we read them changes.",
    },
    {
      kind: "text",
      body: "Two's complement writes a negative number like this: take the bits of the positive number, flip every bit, then add 1. The top bit is 1 for every negative number.\n\nThe big advantage is that the adder does not need to know the sign. The same adding circuit works for both.",
    },
    {
      kind: "code",
      body: "5  = 00000101\nflip = 11111010\n+1   = 11111011   (this is -5)\n\n  11111011\n+ 00000101\n= 1 00000000   (the carry out of the top is dropped, so 0)",
      caption: "Eight bits are enough to see the idea. A register does the same with 32.",
    },
    {
      kind: "predict",
      question: "In a 32-bit register, which bits does -1 hold, written in hex? And what do you get when you add 1 to it?",
      answer: "-1 is 0xFFFFFFFF: all 32 bits are 1. Adding 1 gives 0, because the carry out of the top bit is dropped. This is why -1 + 1 = 0 works with no special case.",
    },
    {
      kind: "predict",
      question: "A register holds the largest signed number, 0x7FFFFFFF. What does adding 1 give, read as a signed number?",
      answer: "-2147483648, which is 0x80000000. The top bit turns on, so the number now reads as negative. Nothing warns you: the adder just carried.",
    },
    {
      kind: "text",
      body: "Whether a number is signed or unsigned is decided by the instruction, not by the register. slt compares two numbers as signed. sltu compares them as unsigned.\n\nThe same bits can give different answers. 0xFFFFFFFF is -1 as a signed number, but the largest value there is as an unsigned number.",
    },
    {
      kind: "predict",
      question: "x1 holds -1 and x2 holds 1. What does slt x3, x1, x2 give, and what does sltu x4, x1, x2 give?",
      answer: "slt gives 1, because -1 is less than 1. sltu gives 0, because as an unsigned number -1 is 0xFFFFFFFF, which is larger than 1.",
    },
    {
      kind: "code",
      body: "li x1, -1\nli x2, 1\nslt x3, x1, x2\nsltu x4, x1, x2\naddi x5, x1, 1\nlui x6, 0x80000\naddi x7, x6, -1\naddi x8, x7, 1",
      caption: "lui puts 0x80000 in the top 20 bits, so x6 is 0x80000000. Taking 1 away gives x7 = 0x7FFFFFFF.",
    },
    {
      kind: "lab",
      lab: "cpu",
      task: "Type the program above, step through it, and compare x3, x4, x5 and x8 with your predictions.",
    },
  ],
  challenges: ["predict-twos-complement", "predict-signed-vs-unsigned"],
};

const aluAndRegisters: Lesson = {
  id: "alu-and-registers",
  title: "The ALU and registers",
  summary: "How instructions read registers, compute in the ALU and write the result back.",
  concepts: ["registers", "alu"],
  requires: ["binary-twos-complement"],
  minutes: 12,
  blocks: [
    {
      kind: "text",
      body: "The CPU keeps its working values in 32 registers, x0 to x31. An instruction reads two registers, the ALU computes on them, and the result is written back to a third register.\n\nadd x3, x1, x2 reads x1 and x2 and writes x3.",
    },
    {
      kind: "text",
      body: "Register x0 is special. It always reads as 0, and anything written to it is thrown away. That gives every program a free zero.\n\nli x1, 5 is really addi x1, x0, 5: it adds 5 to zero. Comparing a register with x0 is how a program tests for zero.",
    },
    {
      kind: "code",
      body: "li x1, 9\naddi x0, x1, 4\nadd x2, x0, x1",
    },
    {
      kind: "predict",
      question: "After this program, what do x0 and x2 hold?",
      answer: "x0 holds 0 and x2 holds 9. The write to x0 is thrown away, so the add computes 0 + 9.",
    },
    {
      kind: "text",
      body: "The ALU does arithmetic (add, sub), logic (and, or, xor) and shifts (sll, srl, sra). Shifting left by n multiplies by 2 to the power n.\n\nShifting right by n divides by 2 to the power n, rounding down. srl fills the new top bits with zeros. sra copies the sign bit instead, so negative numbers stay negative.",
    },
    {
      kind: "code",
      body: "li x1, 6\nslli x2, x1, 2\nsrai x3, x2, 1",
    },
    {
      kind: "predict",
      question: "What do x2 and x3 hold after this program?",
      answer: "x2 is 24, because shifting left by 2 multiplies 6 by 4. x3 is 12, because shifting 24 right by 1 divides it by 2.",
    },
    {
      kind: "text",
      body: "A loop uses a register as a counter and a branch to jump back. bne x2, x0, loop jumps back while x2 is not zero.\n\nThe counter must change inside the loop, or the loop never ends.",
    },
    {
      kind: "code",
      body: "li x1, 0\nli x2, 3\nloop: add x1, x1, x2\naddi x2, x2, -1\nbne x2, x0, loop",
    },
    {
      kind: "predict",
      question: "What do x1 and x2 hold when this loop ends?",
      answer: "x1 is 6, which is 3 + 2 + 1, and x2 is 0. The counter is decremented before bne tests it, so the loop ends when x2 reaches 0.",
    },
    {
      kind: "lab",
      lab: "cpu",
      task: "Type the loop into the CPU lab and step through it. Watch x1 and x2 change on every pass, and use Step back to replay a pass.",
    },
  ],
  challenges: ["predict-sum-loop", "predict-shifts", "predict-x0"],
};

const memoryHierarchyLocality: Lesson = {
  id: "memory-hierarchy-locality",
  title: "Memory hierarchy and locality",
  summary: "Why a small, fast cache works, and how block size uses the neighbours of an address.",
  concepts: ["locality", "cache-mapping"],
  requires: [],
  minutes: 12,
  blocks: [
    {
      kind: "text",
      body: "Fast memory is small and expensive. Big memory is slow. No memory is both.\n\nA cache is a small, fast memory that keeps copies of recently used data close to the CPU. It works because programs do not touch memory at random.",
    },
    {
      kind: "text",
      body: "Temporal locality: an address used now is likely to be used again soon, like a loop counter.\n\nSpatial locality: addresses near the one just used are likely to be used soon, like the next element of an array. A cache keeps recent data for the first, and loads a whole block of neighbouring bytes for the second.",
    },
    {
      kind: "predict",
      question: "A loop reads an array one 4-byte word at a time, 16 reads in a row. The cache loads a 16-byte block on every miss, and everything fits. How many of the 16 reads miss?",
      answer: "4. A 16-byte block holds four words, so one miss brings in the next three words as well. 16 reads cost 4 misses.",
    },
    {
      kind: "predict",
      question: "Same loop, but the blocks are only 8 bytes. How many of the 16 reads miss now?",
      answer: "8. An 8-byte block holds two words, so every second read hits. Smaller blocks use less of the spatial locality.",
    },
    {
      kind: "text",
      body: "Bigger blocks help only when the extra bytes get used. A block that is too big also wastes space: with a fixed cache size, bigger blocks mean fewer lines.\n\nA 128-byte cache with 128-byte blocks has a single line, so two different blocks would evict each other on every access.",
    },
    {
      kind: "lab",
      lab: "cache",
      task: "Set the capacity to 128 B and the cache to direct-mapped. Enter the 16 addresses 0x0000, 0x0004, 0x0008 and so on up to 0x003C, one per line. Try block sizes 8, 16 and 32 and compare the misses with your predictions.",
    },
  ],
  challenges: ["cache-predict-hits", "cache-stride-array"],
};

const cacheMapping: Lesson = {
  id: "cache-mapping",
  title: "Cache mapping",
  summary: "How an address is split into tag, index and offset, and why two blocks can fight over one line.",
  concepts: ["cache-mapping", "associativity"],
  requires: ["memory-hierarchy-locality"],
  minutes: 15,
  blocks: [
    {
      kind: "text",
      body: "A cache cuts every address into three fields. The offset, the lowest bits, picks the byte inside a block. The index picks which line, or set, to look in. The tag, the remaining high bits, is stored with the line, and the cache compares it to know which block is there.",
    },
    {
      kind: "text",
      body: "The number of bits in each field follows from the design. Offset bits are log2 of the block size. Index bits are log2 of the number of sets. The tag takes the rest of the 16 address bits.\n\nA 64-byte cache with 16-byte blocks has 4 lines. Direct-mapped, that is 4 sets: 4 offset bits, 2 index bits and 10 tag bits.",
    },
    {
      kind: "code",
      body: "address 0x00D5 = 0000 0000 1101 0101\n\noffset = 0101       = 5\nindex  = 01         = 1\ntag    = 0000000011 = 3",
      caption: "The 64-byte, 16-byte-block, direct-mapped cache. The low 4 bits are the offset, the next 2 are the index.",
    },
    {
      kind: "predict",
      question: "In the same cache, what are the tag, index and offset of the address 0x2B6C?",
      answer: "Offset 12 (0xC), index 2, tag 173 (0xAD). In binary 0x2B6C is 0010 1011 0110 1100: the low 4 bits are the offset, the next 2 bits (10) are the index, and the top 10 bits are the tag.",
    },
    {
      kind: "text",
      body: "In a direct-mapped cache each block can live in only one line. Two blocks with the same index take turns evicting each other, even while other lines are empty.\n\nAn n-way set-associative cache gives every block n possible lines in its set. More ways means fewer of these conflicts, at the cost of comparing more tags.",
    },
    {
      kind: "predict",
      question: "The same 64-byte direct-mapped cache reads 0x00, 0x40, 0x00 and 0x40. How many reads hit? And how many would hit if the cache were 2-way, with the same size?",
      answer: "None hit when direct-mapped. 0x00 and 0x40 are blocks 0 and 4, which both have index 0, so each read evicts the other. With 2 ways both blocks sit in the same set together, so the last two reads hit.",
    },
    {
      kind: "lab",
      lab: "cache",
      task: "Enter those four addresses in the Cache lab with a 64 B capacity and 16 B blocks. Compare direct-mapped with 2-way and watch which reads hit.",
    },
  ],
  challenges: ["cache-address-split", "cache-fit-two-blocks"],
};

export const LESSONS: Lesson[] = [binaryTwosComplement, aluAndRegisters, memoryHierarchyLocality, cacheMapping];
