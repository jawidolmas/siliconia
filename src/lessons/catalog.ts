import type { Lesson } from "./types";

/**
 * The ten lessons of docs/CURRICULUM_AND_PROGRESS.md, in curriculum order, then the two pipeline lessons of Phase 3 and
 * the four debugger lessons of Phase 4.
 * Every number in a lesson is checked against the simulators in lessons.test.ts.
 * Review before release (step 11): compare each claim with Patterson and Hennessy, Computer Organization and Design,
 * RISC-V Edition. Chapter 2 covers signed and unsigned numbers and the arithmetic instructions. Chapter 4 covers the
 * single-cycle datapath and its control signals. Chapter 5 covers locality, the basics of caches, associativity,
 * replacement, the three kinds of miss, AMAT and write policies. The claim list is in docs/CONTENT_REVIEW.md.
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
  requires: ["loads-and-stores"],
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

const loadsAndStores: Lesson = {
  id: "loads-and-stores",
  title: "Loads and stores",
  summary: "How a program moves words between registers and data memory, and how an address is made.",
  concepts: ["memory-access"],
  requires: ["alu-and-registers"],
  minutes: 12,
  blocks: [
    {
      kind: "text",
      body: "Registers hold only 32 values. Everything else lives in data memory, which is much bigger. lw copies a word from memory into a register. sw copies a register into memory.\n\nMemory is addressed in bytes, and a word is 4 bytes. So word 0 is at address 0, word 1 is at address 4, word 2 is at address 8, and word n is at address 4n.",
    },
    {
      kind: "text",
      body: "The address of a load or a store is a register plus a constant offset. lw x3, 8(x1) reads the word at address x1 + 8. The ALU does that addition.\n\nWith x0 as the base register the address is just the constant, so sw x1, 4(x0) stores into word 1. A store changes memory and no register. A load changes a register and no memory.",
    },
    {
      kind: "code",
      body: "li x1, 11\nli x2, 30\nsw x1, 8(x0)\nsw x2, 12(x0)\nlw x3, 12(x0)\nlw x4, 8(x0)",
    },
    {
      kind: "predict",
      question: "After this program, what do x3 and x4 hold, and what do memory words 2 and 3 hold?",
      answer: "x3 is 30 and x4 is 11. The stores went to addresses 8 and 12, which are words 2 and 3, so word 2 holds 11 and word 3 holds 30. The loads read them back in the opposite order.",
    },
    {
      kind: "text",
      body: "To walk through an array, keep a pointer in a register and add 4 to it after every access. The pointer is the base address, and a branch tests when it reaches the end.\n\nThe same register can be both the address and the value. That makes the memory easy to predict: each word ends up holding its own address.",
    },
    {
      kind: "code",
      body: "li x1, 0\nli x2, 12\nloop: sw x1, 0(x1)\naddi x1, x1, 4\nbne x1, x2, loop",
    },
    {
      kind: "predict",
      question: "How many times does the loop run? What do x1 and memory words 0, 1 and 2 hold at the end?",
      answer: "Three times, with x1 equal to 0, 4 and 8. At the end x1 is 12, which stops the loop. Word 0 holds 0, word 1 holds 4 and word 2 holds 8: each word holds its own address.",
    },
    {
      kind: "predict",
      question: "x1 holds 8, and word 2 of memory holds 77. What does lw x5, 0(x1) put in x5?",
      answer: "77. The address is x1 + 0 = 8, and address 8 is word 2. The base register does not have to be x0. Any register can point into memory.",
    },
    {
      kind: "lab",
      lab: "cpu",
      task: "Type the first program into the CPU lab and step through it. Watch data memory change on each sw, and compare x3 and x4 with your prediction.",
    },
  ],
  challenges: ["predict-memory-roundtrip", "predict-array-fill"],
};

const controlFlow: Lesson = {
  id: "control-flow",
  title: "Control flow",
  summary: "How branches and jumps change the program counter to make loops and decisions.",
  concepts: ["branches"],
  requires: ["alu-and-registers"],
  minutes: 12,
  blocks: [
    {
      kind: "text",
      body: "The PC register holds the address of the next instruction. Each instruction is 4 bytes, so normally the PC just moves from 0 to 4 to 8. A branch or a jump puts a different address in the PC instead.\n\nThis is how a program repeats a loop or skips an instruction.",
    },
    {
      kind: "text",
      body: "beq, bne, blt and bge compare two registers. If the condition is true, the PC jumps to the label. If not, the program falls through to the next instruction. blt and bge compare signed numbers.\n\nThere is no branch on zero. A program compares with x0, which always holds 0. You write labels, and the assembler turns them into distances.",
    },
    {
      kind: "code",
      body: "li x1, 1\nli x2, 20\nli x3, 0\nloop: add x1, x1, x1\naddi x3, x3, 1\nblt x1, x2, loop",
    },
    {
      kind: "predict",
      question: "How many times does the loop body run, and what do x1 and x3 hold at the end?",
      answer: "5 times. x1 doubles on every pass: 2, 4, 8, 16, 32. The branch is taken while x1 is less than 20, so it is taken after 16 but not after 32. x1 is 32 and x3 is 5.",
    },
    {
      kind: "text",
      body: "A jump always goes. jal rd, label writes the address of the next instruction into rd, then jumps to the label. That saved address is a return address, so code can come back later.\n\nIf you do not need it, use x0 as rd, because writes to x0 are thrown away. The assembler writes j label for that.",
    },
    {
      kind: "code",
      body: "li x1, 7\nli x2, 7\nbeq x1, x2, same\nli x3, 1\nj end\nsame: li x3, 2\nend: addi x4, x3, 10",
    },
    {
      kind: "predict",
      question: "Which li instructions run, and what do x3 and x4 hold at the end?",
      answer: "x1 equals x2, so beq jumps to same. The first li x3 and the j are skipped. x3 is 2 and x4 is 12. If the branch were not taken, the j would skip the second li instead.",
    },
    {
      kind: "code",
      body: "li x1, 1\njal x5, far\nli x2, 5\nfar: li x3, 6",
    },
    {
      kind: "predict",
      question: "The jal is the second instruction, at address 4. What do x5, x2 and x3 hold at the end?",
      answer: "x5 is 8, the address of the instruction after the jal. x2 stays 0, because the jump skips its li. x3 is 6.",
    },
    {
      kind: "lab",
      lab: "cpu",
      task: "Type the if and else program into the CPU lab. Step through it and watch the PC jump over the instructions that are skipped.",
    },
  ],
  challenges: ["predict-branch-count", "predict-jal-link"],
};

const singleCycleDatapath: Lesson = {
  id: "single-cycle-datapath",
  title: "The single-cycle datapath",
  summary: "How control signals steer one instruction through fetch, register read, ALU, memory and write-back.",
  concepts: ["control-signals"],
  requires: ["loads-and-stores", "control-flow"],
  minutes: 15,
  blocks: [
    {
      kind: "text",
      body: "A single-cycle CPU finishes each instruction in one clock cycle. The PC fetches the instruction, the registers are read, the ALU computes, data memory is read or written, and the result is written back to a register. Only one instruction is in flight at a time.",
    },
    {
      kind: "text",
      body: "The datapath is the set of wires and units that carry values. The control unit carries no values. It reads the instruction and sets control signals that steer the datapath.\n\nregWrite lets a result be written to a register. aluSrc picks the second ALU input: a register when 0, the immediate when 1. memRead and memWrite read and write data memory. memToReg picks what is written back: the ALU result when 0, the memory output when 1. branch and jump let the PC change. aluOp picks the ALU operation.",
    },
    {
      kind: "code",
      body: "          regWrite aluSrc memRead memWrite memToReg branch jump aluOp\nadd       1        0      0       0        0        0      0    add\nlw        1        1      1       0        1        0      0    add\nsw        0        1      0       1        0        0      0    add\nbeq       0        0      0       0        0        1      0    sub\njal       1        0      0       0        0        0      1    none",
      caption: "The control signals this lab's control unit sets for five instructions. The ALU computes the address for lw and sw.",
    },
    {
      kind: "predict",
      question: "For lw x2, 4(x1), which of regWrite, aluSrc, memWrite and memToReg are 1? What does the ALU compute?",
      answer: "regWrite, aluSrc and memToReg are 1, and memWrite is 0. The ALU adds x1 and the offset 4 to make the address. The memory output goes back to x2 because memToReg is 1.",
    },
    {
      kind: "predict",
      question: "sw writes no register. Which of regWrite and memWrite is 1 for sw, and which is 1 for lw?",
      answer: "memWrite is 1 for sw and regWrite is 0. For lw it is the other way round: regWrite is 1 and memWrite is 0. One instruction writes memory, the other writes a register.",
    },
    {
      kind: "text",
      body: "When one signal is wrong, the symptom shows exactly what that signal steers. A register that never changes points at regWrite. A wrong second ALU input points at aluSrc.\n\nSo you can find a broken signal by asking two questions: what should this program have changed, and what did it change?",
    },
    {
      kind: "lab",
      lab: "cpu",
      task: "Type an lw, an sw and a beq into the CPU lab and step through them. Read which control signals are on for each instruction and compare them with the table.",
    },
  ],
  challenges: ["predict-faulty-cpu", "find-bug-which-signal", "find-bug-regwrite"],
};

const debuggingDatapath: Lesson = {
  id: "debugging-the-datapath",
  title: "Debugging the datapath",
  summary: "How to turn a wrong result into the one control fault that explains it.",
  concepts: ["debugging"],
  requires: ["single-cycle-datapath"],
  minutes: 15,
  blocks: [
    {
      kind: "text",
      body: "Debugging a CPU is detective work. You have a program, the result a healthy CPU would give, and the result you actually got. Find the first register or memory word that is wrong. Then ask which control signal or unit could produce exactly that error.",
    },
    {
      kind: "text",
      body: "Do not decide from one run. Different faults can leave the same picture on one program. The way out is to find a second program on which the suspects behave differently, run it, and keep only the fault that still matches.",
    },
    {
      kind: "text",
      body: "Faults come in two kinds. A signal stuck at 0 removes one action completely. A wrong decision or a wrong operation leaves the actions in place but changes what they do, such as a branch that goes the opposite way.",
    },
    {
      kind: "code",
      body: "li x1, 4\nli x2, 6\nadd x3, x1, x2",
      caption: "Run on a faulty CPU, x1, x2 and x3 all end at 0.",
    },
    {
      kind: "predict",
      question: "Two faults give that picture: regWrite stuck at 0 and aluSrc stuck at 0. Why does aluSrc stuck at 0 also leave x1 at 0?",
      answer: "li x1, 4 is addi x1, x0, 4, which needs the immediate as the second ALU input. With aluSrc stuck at 0 the ALU reads a register instead, and that register holds 0, so the result is 0. Both faults leave every register at 0 on this program.",
    },
    {
      kind: "code",
      body: "jal x6, 8\nli x7, 1\nli x8, 2",
      caption: "A second program for telling the two suspects apart.",
    },
    {
      kind: "predict",
      question: "What do x6, x7 and x8 hold under each of the two faults? Which register tells them apart?",
      answer: "With aluSrc stuck at 0, jal still writes its return address, so x6 is 4, while x7 and x8 stay 0. With regWrite stuck at 0 nothing is written, so x6 is 0 as well. Only x6 differs, and that tells the faults apart.",
    },
    {
      kind: "text",
      body: "In the lab you can inject a fault and run any program. Use this to test your suspects. Pick one, run the program, compare the registers with the ones you were given, and cross out the faults that do not match.\n\nThe challenges work the same way. Your answer is also run on programs you cannot see.",
    },
    {
      kind: "lab",
      lab: "cpu",
      task: "Run both programs on a healthy CPU, then with each of the two faults injected. Compare x6, x7 and x8 in every run.",
    },
  ],
  challenges: ["find-bug-memwrite", "find-bug-memtoreg", "find-bug-branch-inverted", "find-bug-alu-op"],
};

const associativityReplacementMisses: Lesson = {
  id: "associativity-replacement-misses",
  title: "Associativity, replacement and misses",
  summary: "Why a cache misses, which misses more ways can remove, and how a replacement policy chooses its victim.",
  concepts: ["associativity", "replacement", "miss-types"],
  requires: ["cache-mapping"],
  minutes: 15,
  blocks: [
    {
      kind: "text",
      body: "Every miss has one of three causes. A compulsory miss is the first read of a block: it was never in the cache. A capacity miss happens when the cache is too small: even a fully associative cache of the same size would have missed.\n\nA conflict miss happens when a fully associative cache of the same size would have hit. The mapping caused the miss, not the size.",
    },
    {
      kind: "code",
      body: "cache: 64 bytes, 16-byte blocks, 2-way (2 sets), LRU\n\nR 0x0000\nR 0x0020\nR 0x0040\nR 0x0000",
      caption: "The blocks at 0x00, 0x20 and 0x40 all map to set 0. The 2-way set holds only two of them.",
    },
    {
      kind: "predict",
      question: "How many of these four reads hit? How many misses are compulsory, conflict and capacity?",
      answer: "No read hits. The first three misses are compulsory, because each block is new. The last read of 0x00 was evicted from the set by 0x40, but a fully associative cache with 4 lines would still hold all three blocks. So it is a conflict miss: 0 hits, 3 compulsory, 1 conflict, 0 capacity.",
    },
    {
      kind: "text",
      body: "More ways remove conflict misses, because blocks that share a set get more places to live. Fully associative has a single set, so it has no conflict misses at all.\n\nMore ways do not remove compulsory or capacity misses. Bigger blocks help with compulsory misses, because the neighbours arrive early. A bigger cache helps with capacity misses. Each has a cost: bigger blocks take longer to fetch and leave fewer lines, and a bigger cache costs more and can be slower.",
    },
    {
      kind: "predict",
      question: "The same four reads run on a fully associative cache of the same 64 bytes. How many hit?",
      answer: "One hit, the last read of 0x00. The cache has 4 lines, so the three blocks all stay, and the conflict miss becomes a hit. The three compulsory misses remain.",
    },
    {
      kind: "text",
      body: "When a set is full and a new block arrives, a replacement policy picks the victim. LRU evicts the line used longest ago. FIFO evicts the line that arrived first, even if it was used a moment ago. Random picks any line.\n\nLRU notices reuse and FIFO does not. That is the only difference between them.",
    },
    {
      kind: "code",
      body: "cache: 32 bytes, 16-byte blocks, fully associative (2 lines)\n\nR 0x0000   (block A)\nR 0x0010   (block B)\nR 0x0000   (block A)\nR 0x0020   (block C)\nR 0x0000   (block A)",
    },
    {
      kind: "predict",
      question: "How many of the five reads hit with LRU, and how many with FIFO?",
      answer: "LRU gets 2 hits and FIFO gets 1. With LRU, the second read of A makes B the oldest, so C evicts B, and A hits again. With FIFO, A is still the first to arrive, so C evicts A, and the last read of A misses.",
    },
    {
      kind: "lab",
      lab: "cache",
      task: "Enter the five reads with a 32 B capacity, 16 B blocks and a fully associative cache. Switch between LRU and FIFO and watch which block each policy evicts.",
    },
  ],
  challenges: ["cache-kill-conflicts", "cache-policy-lru-vs-fifo", "cache-classify-misses"],
};

const cachePerformance: Lesson = {
  id: "cache-performance",
  title: "Cache performance and design",
  summary: "How to turn hits and misses into an average access time, and what write policies do to memory traffic.",
  concepts: ["amat", "write-policy"],
  requires: ["associativity-replacement-misses"],
  minutes: 15,
  blocks: [
    {
      kind: "text",
      body: "Hits and misses become one number with the average memory access time, AMAT. AMAT = hit time + miss rate x miss penalty.\n\nEvery access pays the hit time. The miss rate is the fraction of accesses that also pay the miss penalty. The times are assumptions you choose for a design. This lab does not measure a real chip.",
    },
    {
      kind: "predict",
      question: "The hit time is 2 cycles and the miss penalty is 50 cycles. A trace of 5 reads has 1 miss. What is the AMAT?",
      answer: "12 cycles. The miss rate is 1 in 5, which is 0.2, and 0.2 x 50 = 10. Add the hit time of 2 to get 12.",
    },
    {
      kind: "text",
      body: "A change can lower the miss rate and still make the design worse, if it also raises the hit time by too much. More ways can remove misses but take more work per lookup. You have to put both numbers into the formula to see which design wins.",
    },
    {
      kind: "predict",
      question: "Design A has a miss rate of 5% and a hit time of 1 cycle. Design B has a miss rate of 2% and a hit time of 2 cycles. The miss penalty is 100 cycles. Which has the lower AMAT?",
      answer: "B. A gives 1 + 0.05 x 100 = 6 cycles. B gives 2 + 0.02 x 100 = 4 cycles. The slower hit is paid back by the smaller miss rate, because the miss penalty is so large.",
    },
    {
      kind: "text",
      body: "Writes need a policy too. Write-through sends every write to memory as well as the cache: simple, but it makes a lot of memory traffic. Write-back updates only the cache and marks the line dirty. Memory is written only when a dirty line is evicted.\n\nA second choice is what to do when a write misses. Write-allocate loads the block into the cache first. No-write-allocate sends the write straight to memory and leaves the cache alone.",
    },
    {
      kind: "code",
      body: "cache: 64 bytes, direct-mapped, 16-byte blocks\n\nW 0x0000\nW 0x0004\nW 0x0008\nW 0x000C\nR 0x0040",
      caption: "0x00 and 0x40 map to the same line, so the read evicts the block that was written.",
    },
    {
      kind: "predict",
      question: "How many writes reach memory with write-through plus write-allocate, and how many with write-back plus write-allocate?",
      answer: "Write-through sends all 4 writes: 4. Write-back sends none while the line is in the cache. The read of 0x40 then evicts the dirty line, and that one write-back is the only memory write: 1.",
    },
    {
      kind: "predict",
      question: "How many writes reach memory with write-back plus no-write-allocate?",
      answer: "4. Without allocation, no write ever puts the block in the cache, so all four writes miss and go straight to memory. The read at the end then evicts nothing dirty.",
    },
    {
      kind: "lab",
      lab: "cache",
      task: "Enter the five accesses with a 64 B direct-mapped cache and 16 B blocks. Try each write policy with each write-miss choice and read the writes to memory. Then change the hit time and miss penalty and watch the AMAT.",
    },
  ],
  challenges: ["cache-minimize-amat", "cache-write-policy"],
};

const pipeliningAndDataHazards: Lesson = {
  id: "pipelining-and-data-hazards",
  title: "Pipelining and data hazards",
  summary: "How five stages overlap, why a dependent instruction may have to wait, and how forwarding removes most of the waiting.",
  concepts: ["pipelining", "data-hazards", "forwarding"],
  requires: ["single-cycle-datapath"],
  minutes: 15,
  blocks: [
    {
      kind: "text",
      body: "A single-cycle CPU finishes one instruction before it starts the next. A pipeline cuts the work into five stages: IF fetches, ID reads registers, EX computes, MEM touches memory and WB writes the result. While one instruction is in EX, the next is already in ID.\n\nOnce the pipeline is full, one instruction finishes every cycle. The first one needs 5 cycles to get through.",
    },
    {
      kind: "code",
      body: "addi x1, x0, 1\naddi x2, x0, 2\naddi x3, x0, 3\naddi x4, x0, 4",
      caption: "Four instructions that do not depend on each other",
    },
    {
      kind: "predict",
      question: "Nothing here waits for anything. How many cycles does the pipeline need for these four instructions?",
      answer: "8 cycles. The first instruction takes 5 cycles. Each of the other three finishes one cycle after the one before it: 5 + 3 = 8. In general, N instructions with no waiting take N + 4 cycles.",
    },
    {
      kind: "text",
      body: "A data hazard appears when an instruction needs a result that an earlier instruction has not written yet. The producer writes its result in WB, but the consumer reads its registers in ID, which can happen earlier.\n\nWithout any help, the consumer waits in ID until the result is in the register file. Each cycle it waits is a stall.",
    },
    {
      kind: "code",
      body: "addi x1, x0, 5\nadd  x2, x1, x1",
      caption: "The add needs x1 from the instruction right before it",
    },
    {
      kind: "predict",
      question: "This pipeline has no forwarding. Two instructions take 2 + 4 = 6 cycles when nothing waits. How many cycles do they take here, and how many of them are stalls?",
      answer: "8 cycles, of which 2 are stalls. The add is one step behind its producer. It must wait in ID until the addi has left MEM, and that costs 2 cycles. x2 ends as 10 either way. A stall changes the time, never the answer.",
    },
    {
      kind: "text",
      body: "Forwarding fixes most of this. The result of an ALU instruction exists at the end of EX. A forwarding path copies it from the EX/MEM or MEM/WB register straight into the ALU input of the next instruction, without waiting for WB.\n\nWith forwarding on, the addi and add above need no stall at all: 6 cycles.",
    },
    {
      kind: "code",
      body: "li x1, 4\nsw x1, 0(x0)\nlw x2, 0(x0)\nadd x3, x2, x2",
      caption: "A load followed by its user",
    },
    {
      kind: "predict",
      question: "Forwarding is on. A load gets its data only at the end of MEM, and the add needs it at the start of EX. How many stall cycles does this program have, and how many cycles in total?",
      answer: "1 stall and 9 cycles. 4 instructions take 4 + 4 = 8 cycles, and the add waits 1 cycle for the loaded value. Forwarding cannot pass on data that does not exist yet. This one-cycle stall is called the load-use stall. With forwarding off, the same program takes 12 cycles.",
    },
    {
      kind: "text",
      body: "This lab uses one fixed model. Branches are resolved in EX. A store that uses a loaded value waits for the load-use stall like any other user. Some textbooks resolve branches earlier or forward into MEM, so their cycle counts can differ from the lab by a cycle or two. The lab shows every stall, so you can always see why.",
    },
    {
      kind: "lab",
      lab: "pipeline",
      task: "Type the load program into the pipeline lab. Run it with forwarding on and off, and read the cycle-by-cycle diagram to find the stalls.",
    },
  ],
  challenges: ["predict-pipeline-dependency-chain", "predict-pipeline-load-use", "find-bug-pipeline-forwarding"],
};

const controlHazardsAndBranchPrediction: Lesson = {
  id: "control-hazards-and-branch-prediction",
  title: "Control hazards and branch prediction",
  summary: "What a branch costs in a pipeline, and how guessing its direction saves cycles.",
  concepts: ["control-hazards", "branch-prediction"],
  requires: ["pipelining-and-data-hazards", "control-flow"],
  minutes: 15,
  blocks: [
    {
      kind: "text",
      body: "A branch is a problem for a pipeline. The pipeline learns whether the branch is taken only in EX. By then it has already fetched the two instructions behind it, and it does not know if they are the right ones. This is a control hazard.\n\nThere are two simple ways out. Stall: stop fetching until the branch resolves. Or guess: keep fetching and throw the work away if the guess was wrong.",
    },
    {
      kind: "text",
      body: "The stall policy holds fetch for 2 cycles on every branch, taken or not. The predict-not-taken policy fetches on. If the branch is not taken, the guess was right and nothing is lost. If it is taken, the 2 fetched instructions are squashed, which costs the same 2 cycles as a stall.\n\nSo guessing can never be worse than stalling, and it is free when the guess is right.",
    },
    {
      kind: "code",
      body: "li x1, 1\nbeq x1, x0, end\naddi x3, x0, 1\nend: nop\nnop\nnop",
      caption: "A branch that is not taken",
    },
    {
      kind: "predict",
      question: "The beq is not taken here. Six instructions run in total. How many cycles does the program take with the stall policy, and how many with predict not taken?",
      answer: "12 cycles with the stall policy: 6 + 4 = 10, plus 2 stall cycles for the branch. 10 cycles with predict not taken, because the guess was right and nothing was squashed.",
    },
    {
      kind: "text",
      body: "A loop branch is taken almost every time, so predict not taken is wrong almost every time. A dynamic predictor remembers what each branch did. A 1-bit predictor remembers only the last outcome. A 2-bit predictor uses a counter, so one surprise does not change its mind.\n\nThe predictor also keeps the branch target, in a branch target buffer. A branch it has never seen is predicted not taken.",
    },
    {
      kind: "code",
      body: "li   x1, 0\nli   x2, 6\nloop: addi x1, x1, 1\nbne  x1, x2, loop\nnop\nnop",
      caption: "A loop that runs six times",
    },
    {
      kind: "predict",
      question: "With predict not taken, the bne is taken on passes 1 to 5 and not taken on pass 6. How many branches are mispredicted, how many instructions are squashed, and how many cycles does the program take? 16 instructions retire.",
      answer: "5 mispredicts, 10 squashed instructions and 30 cycles: 16 + 4 + 10. With the stall policy it takes 32 cycles, because all 6 branches pay 2 cycles.",
    },
    {
      kind: "predict",
      question: "Now use a 1-bit predictor on the same loop. It is wrong on the first pass, because it has never seen this branch. After that it predicts taken. How many mispredicts does it make, and how many cycles does the program take?",
      answer: "2 mispredicts: the first pass, and the last pass, when it predicts taken but the loop exits. That is 4 squashed instructions and 24 cycles. A 2-bit predictor gives the same result here. It wins when a loop is entered again and again.",
    },
    {
      kind: "lab",
      lab: "pipeline",
      task: "Type the six-pass loop into the pipeline lab. Run it with each of the four branch policies and compare cycles, squashed instructions and mispredicts. Then compare two policies side by side.",
    },
  ],
  challenges: ["predict-pipeline-branch-flush", "pipeline-pick-branch-policy"],
};

const pointersAndAddresses: Lesson = {
  id: "pointers-and-addresses",
  title: "Pointers and addresses",
  summary: "A pointer is a number that says where another value lives.",
  concepts: ["pointers"],
  requires: ["loads-and-stores"],
  minutes: 8,
  blocks: [
    { kind: "text", body: "Every variable lives somewhere in memory, and that place has a number: its address. &x gives the address of x. A pointer is a variable that holds such an address.\n\n*p means: go to the address in p. Reading *p is a load. Writing *p is a store." },
    { kind: "code", body: "int main(void) {\n  int x = 4;\n  int y = 10;\n  int *p = &x;\n  *p = *p + 1;\n  p = &y;\n  *p = x * 3;\n  return 0;\n}", caption: "One pointer, two targets." },
    { kind: "predict", question: "What are x and y just before return?", answer: "x is 5 and y is 15. Line 5 changes x through p. Line 6 only moves p. Line 7 writes to y, using the new x." },
    { kind: "text", body: "Arguments are copies. A function that receives an int cannot change the caller's variable. A function that receives its address can, because it stores through that address." },
    { kind: "lab", lab: "debugger", task: "Paste the program into the debugger and step through it. Open Pointers and watch the arrow from p move from x to y." },
  ],
  challenges: ["predict-pointer-write", "predict-swap"],
};

const stackAndHeap: Lesson = {
  id: "stack-and-heap",
  title: "Stack and heap",
  summary: "Who owns a piece of memory, how long it lives, and three ways to get that wrong.",
  concepts: ["heap"],
  requires: ["pointers-and-addresses"],
  minutes: 10,
  blocks: [
    { kind: "text", body: "Local variables live on the stack. They appear when a function is called and are gone when it returns.\n\nHeap memory is asked for with malloc and lasts until you give it back with free. Only the pointer tells you where it is." },
    { kind: "code", body: "int main(void) {\n  int *a = malloc(3 * sizeof(int));\n  int *b = a;\n  a = malloc(5 * sizeof(int));\n  free(a);\n  return 0;\n}", caption: "Two allocations and one free." },
    { kind: "predict", question: "How many heap bytes are still live just before return, and which pointer can free them?", answer: "12 bytes, the first block. a no longer points to it, but b still does, so free(b) would release it. If b had not kept the address, the block would be leaked." },
    { kind: "text", body: "Three mistakes follow from this. Use after free: reading or writing a block you gave back. Double free: giving it back twice. Leak: losing the last pointer to a block, so it can never be freed." },
    { kind: "lab", lab: "debugger", task: "Run the program and watch the heap table. Then add free(a) a second time, or read a[0] after free, and read the fault message." },
  ],
  challenges: ["predict-heap-count", "bug-use-after-free", "bug-lost-block", "bug-double-free"],
};

const arraysAndBounds: Lesson = {
  id: "arrays-and-bounds",
  title: "Arrays and their bounds",
  summary: "An array is a row of equal cells, and C does not stop you walking past the last one.",
  concepts: ["arrays-bounds"],
  requires: ["pointers-and-addresses"],
  minutes: 8,
  blocks: [
    { kind: "text", body: "An array of 4 ints is 4 cells side by side, 16 bytes in all. a[i] means the cell i places after the start, so the address is the start plus 4 times i.\n\nThe valid indexes are 0 to 3." },
    { kind: "code", body: "int main(void) {\n  int a[4];\n  int sum = 0;\n  for (int i = 0; i < 4; i++) {\n    a[i] = i * 2;\n    sum += a[i];\n  }\n  return sum;\n}", caption: "A loop that stays inside." },
    { kind: "predict", question: "What does this program return? And which index would the loop reach if < became <=?", answer: "It returns 12, which is 0 + 2 + 4 + 6. With <= the loop also uses index 4, one past the end." },
    { kind: "text", body: "Real C may not notice such a write. It can silently change a neighbouring value and fail much later. The debugger here keeps guard space around arrays and stops at the access itself." },
    { kind: "lab", lab: "debugger", task: "Run the program, then change < to <= and run again. Find the line and the address in the fault message." },
  ],
  challenges: ["bug-off-by-one", "bug-stack-array"],
};

const linkedLists: Lesson = {
  id: "linked-lists",
  title: "Linked lists",
  summary: "Blocks on the heap, chained by pointers, ending in NULL.",
  concepts: ["linked-lists"],
  requires: ["stack-and-heap"],
  minutes: 10,
  blocks: [
    { kind: "text", body: "A node is a struct with a value and a pointer to the next node. The list is known only by its head. The last node's next is NULL, which means there is nothing more.\n\np->next is short for (*p).next." },
    { kind: "code", body: "struct node { int value; struct node *next; };\nint main(void) {\n  struct node *head = NULL;\n  for (int i = 1; i <= 4; i++) {\n    struct node *n = malloc(sizeof(struct node));\n    n->value = i;\n    n->next = head;\n    head = n;\n  }\n  int front = head->value;\n  return front;\n}", caption: "Each new node goes in front." },
    { kind: "predict", question: "What does the program return, and how many blocks are still live at the end?", answer: "It returns 4, because the last node added is at the head. All 4 blocks are still live: nothing calls free, so all of them leak." },
    { kind: "text", body: "To walk a list, stop when the pointer is NULL. Following next from NULL reads address 0, which is never mapped. To free a list, save next before you free the node." },
    { kind: "lab", lab: "debugger", task: "Run the program and open Pointers to see the chain being built one node at a time." },
  ],
  challenges: ["predict-list-sum", "bug-list-null"],
};

export const LESSONS: Lesson[] = [
  binaryTwosComplement, aluAndRegisters, loadsAndStores, controlFlow, singleCycleDatapath,
  debuggingDatapath, memoryHierarchyLocality, cacheMapping, associativityReplacementMisses, cachePerformance,
  pipeliningAndDataHazards, controlHazardsAndBranchPrediction,
  pointersAndAddresses, stackAndHeap, arraysAndBounds, linkedLists,
];