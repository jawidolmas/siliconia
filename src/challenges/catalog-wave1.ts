import type { PredictCacheInput, PredictCacheSubmission, PredictInput, PredictSubmission } from "./checkers";
import type { Challenge } from "./types";

/**
 * Wave 1: CPU predictions (catalog 2 to 10) and cache predictions (23 to 25).
 * Every `reference` below was worked out by hand. The test suite runs it through the simulator,
 * so a disagreement between my arithmetic and the engine fails the build.
 */

const cpu = (
  id: string, title: string, concepts: string[], prompt: string, program: string,
  ask: PredictInput["ask"], reference: PredictSubmission, hints: string[], solution: string, fault?: PredictInput["fault"],
): Challenge<PredictInput, PredictSubmission> => ({
  id, title, type: "predict-cpu", lab: "cpu", concepts, prompt, hints, solution, reference,
  cases: [{ id: "main", visibility: "public", label: "Program", input: { program, ask, ...(fault ? { fault } : {}) } }],
});
const R = (regs: Record<number, number>, mem: Record<number, number> = {}): PredictSubmission => ({
  regs: Object.fromEntries(Object.entries(regs).map(([k, v]) => [k, v])), mem: Object.fromEntries(Object.entries(mem).map(([k, v]) => [k, v])),
});

const twosComplement = cpu(
  "predict-twos-complement", "Wrap-around", ["binary-representation", "twos-complement"],
  "Registers are 32 bits wide. Predict the final values. Give signed decimal numbers or 0x hex.",
  `lui x1, 0x80000
addi x2, x1, -1
li x4, -8
addi x5, x4, 3
li x6, -1
addi x3, x6, 1`,
  { regs: [2, 3, 5] },
  R({ 2: 2147483647, 3: 0, 5: -5 }),
  [
    "lui puts its number in the top 20 bits. So x1 is 0x80000000.",
    "0x80000000 is the most negative 32-bit number. Subtracting 1 from it wraps around.",
    "-1 is all ones in 32 bits. Adding 1 carries out of the top and leaves zero.",
  ],
  "x1 = 0x80000000 = -2147483648. Adding -1 wraps to 0x7FFFFFFF = 2147483647, the largest positive number. -8 + 3 = -5. -1 + 1 = 0, because 32 ones plus one carries out of the register.",
);

const signedVsUnsigned = cpu(
  "predict-signed-vs-unsigned", "Signed or unsigned?", ["twos-complement", "alu"],
  "x1 holds -2 and x2 holds 3. Predict the four comparison results (each is 0 or 1).",
  `li x1, -2
li x2, 3
slt x3, x1, x2
sltu x4, x1, x2
slt x5, x2, x1
sltu x6, x2, x1`,
  { regs: [3, 4, 5, 6] },
  R({ 3: 1, 4: 0, 5: 0, 6: 1 }),
  [
    "slt treats both numbers as signed. sltu treats both as unsigned.",
    "As an unsigned number, -2 is 0xFFFFFFFE, a very large value.",
    "Compare 3 with 0xFFFFFFFE for the unsigned cases.",
  ],
  "Signed: -2 < 3 is true, 3 < -2 is false. Unsigned: -2 is 0xFFFFFFFE, so it is larger than 3. sltu x4, x1, x2 asks whether 0xFFFFFFFE < 3, which is false. sltu x6, x2, x1 asks whether 3 < 0xFFFFFFFE, which is true.",
);

const shifts = cpu(
  "predict-shifts", "Shifts", ["alu"],
  "Predict the results. Give signed decimal numbers.",
  `li x1, -16
srai x2, x1, 2
srli x3, x1, 28
slli x4, x1, 1
li x5, 5
sll x6, x5, x5`,
  { regs: [2, 3, 4, 6] },
  R({ 2: -4, 3: 15, 4: -32, 6: 160 }),
  [
    "srai keeps the sign bit as it shifts. srli fills with zeros.",
    "-16 in 32 bits is 0xFFFFFFF0. Shifting right by 28 leaves only the top 4 bits.",
    "sll takes its shift amount from a register, here x5 = 5.",
  ],
  "srai by 2 divides -16 by 4 and keeps the sign: -4. srli by 28 shifts the top 4 ones (0xF) down to the bottom: 15. slli by 1 doubles: -32. sll shifts 5 left by 5: 5 * 32 = 160.",
);

const x0 = cpu(
  "predict-x0", "The zero register", ["registers"],
  "Register x0 is special. Predict the final values of x0, x2 and x3.",
  `li x0, 7
li x1, 5
add x2, x0, x1
addi x0, x1, 1
add x3, x0, x0`,
  { regs: [0, 2, 3] },
  R({ 0: 0, 2: 5, 3: 0 }),
  [
    "What does the register file do when the destination is x0?",
    "x0 reads as 0 no matter what was written.",
    "Work through each line with x0 equal to 0 every time.",
  ],
  "Writes to x0 are thrown away, so x0 is always 0. x2 = 0 + 5 = 5. The second write to x0 is also ignored, so x3 = 0 + 0 = 0.",
);

const roundtrip = cpu(
  "predict-memory-roundtrip", "Store and load", ["memory-access"],
  "Data memory is addressed in bytes, and each word is 4 bytes. Predict the registers and the first two memory words (word 0 is address 0, word 1 is address 4).",
  `li x1, 42
li x2, 7
sw x1, 0(x0)
sw x2, 4(x0)
lw x3, 4(x0)
lw x4, 0(x0)
add x5, x3, x4`,
  { regs: [3, 4, 5], mem: [0, 1] },
  R({ 3: 7, 4: 42, 5: 49 }, { 0: 42, 1: 7 }),
  [
    "The number before the bracket is a byte offset added to the base register.",
    "Address 4 is the second word.",
    "x3 loads from address 4 and x4 loads from address 0.",
  ],
  "42 is stored at address 0 (word 0) and 7 at address 4 (word 1). The loads are in the opposite order: x3 = 7 and x4 = 42. Their sum is 49.",
);

const arrayFill = cpu(
  "predict-array-fill", "Fill an array", ["memory-access", "branches"],
  "This loop stores values into memory, one word at a time. Predict x1, x2 and memory words 0 to 3.",
  `li x1, 0
li x2, 1
li x3, 16
loop: sw x2, 0(x1)
addi x2, x2, 2
addi x1, x1, 4
bne x1, x3, loop`,
  { regs: [1, 2], mem: [0, 1, 2, 3] },
  R({ 1: 16, 2: 9 }, { 0: 1, 1: 3, 2: 5, 3: 7 }),
  [
    "x1 is a byte address. It moves 4 bytes each time round.",
    "The loop stops when x1 reaches 16. How many passes is that?",
    "Each pass stores x2, then adds 2 to it.",
  ],
  "There are 4 passes, with x1 equal to 0, 4, 8 and 12. The stored values are 1, 3, 5 and 7. After the last pass x1 is 16, the loop ends, and x2 has been increased four times to 9.",
);

const branchCount = cpu(
  "predict-branch-count", "How many times round?", ["branches"],
  "Predict x1 (the number of passes) and x2 at the end. blt x0, x2, loop jumps while 0 is less than x2.",
  `li x1, 0
li x2, 10
loop: addi x1, x1, 1
addi x2, x2, -3
blt x0, x2, loop`,
  { regs: [1, 2] },
  R({ 1: 4, 2: -2 }),
  [
    "Write x2 after each pass: 10 minus 3, and so on.",
    "The test happens after the subtraction.",
    "Stop when x2 is no longer greater than 0.",
  ],
  "x2 goes 10, 7, 4, 1, -2. After pass 1 it is 7, after pass 2 it is 4, after pass 3 it is 1, and after pass 4 it is -2, which fails the test. So x1 = 4 and x2 = -2.",
);

const jalLink = cpu(
  "predict-jal-link", "Jump and link", ["branches", "control-signals"],
  "jal writes the address of the next instruction into its destination register, then jumps. Each instruction is 4 bytes and the first is at address 0. Predict x1 to x5.",
  `jal x1, skip
li x2, 99
skip: jal x3, end
li x4, 55
end: li x5, 1`,
  { regs: [1, 2, 3, 4, 5] },
  R({ 1: 4, 2: 0, 3: 12, 4: 0, 5: 1 }),
  [
    "The link is the address of the instruction after the jal.",
    "Two instructions are jumped over. They never run.",
    "The second jal is the third instruction, at address 8.",
  ],
  "The first jal is at address 0, so it saves 4 in x1 and skips the li for x2. The second jal is at address 8, so it saves 12 in x3 and skips the li for x4. Only the last li runs, so x5 = 1.",
);

const faulty = cpu(
  "predict-faulty-cpu", "A CPU that cannot write registers", ["control-signals", "debugging"],
  "This CPU has the fault regWrite stuck at 0: no instruction can write a register. Memory still works. Predict x1 to x3 and memory word 0.",
  `li x1, 5
sw x1, 0(x0)
lw x2, 0(x0)
add x3, x1, x2`,
  { regs: [1, 2, 3], mem: [0] },
  R({ 1: 0, 2: 0, 3: 0 }, { 0: 0 }),
  [
    "li and lw and add all write a register. What happens to each write?",
    "Did x1 ever hold 5?",
    "The store still happens, but it stores whatever x1 holds.",
  ],
  "Nothing is ever written to a register, so x1 stays 0. The store does run, but it stores x1, which is 0, so memory word 0 is 0. The load reads that 0 and cannot write it, and the add result cannot be written either.",
  "regwrite-stuck-low",
);

const hexLine = (n: number) => `R 0x${n.toString(16).toUpperCase().padStart(4, "0")}`;
const trace = (...a: number[]) => a.map(hexLine).join("\n");

const predictHits: Challenge<PredictCacheInput, PredictCacheSubmission> = {
  id: "cache-predict-hits", title: "Count the hits", type: "predict-cache", lab: "cache", concepts: ["cache-mapping"],
  prompt: "A direct-mapped cache is 64 bytes with 16-byte blocks, so it has 4 lines. Predict how many of the 8 reads hit and how many miss.",
  cases: [{
    id: "main", visibility: "public", label: "Eight reads",
    input: { config: { size: 64, block: 16, ways: 1, policy: "lru" }, trace: trace(0x00, 0x10, 0x20, 0x30, 0x00, 0x40, 0x10, 0x00), ask: { counts: ["hits", "misses"] } },
  }],
  hints: [
    "Each address belongs to one line: take the block number (address divided by 16) and keep it modulo 4.",
    "0x00 and 0x40 map to the same line.",
    "A read hits only if the line still holds that block.",
  ],
  solution: "Blocks 0 to 3 fill the 4 lines. The fifth read (0x00) hits. 0x40 is block 4, which shares line 0 with block 0, so it evicts it. 0x10 still hits. The last 0x00 misses because 0x40 replaced it. That is 2 hits and 6 misses.",
  reference: { counts: { hits: 2, misses: 6 }, splits: {} },
};

const addressSplit: Challenge<PredictCacheInput, PredictCacheSubmission> = {
  id: "cache-address-split", title: "Split the address", type: "predict-cache", lab: "cache", concepts: ["cache-mapping", "binary-representation"],
  prompt: "Addresses are 16 bits. The cache is 2-way and 64 bytes with 16-byte blocks. Split the first and third reads into tag, index and offset. Give decimal numbers or 0x hex.",
  cases: [{
    id: "main", visibility: "public", label: "Three reads",
    input: { config: { size: 64, block: 16, ways: 2, policy: "lru" }, trace: trace(0x1a37, 0x0054, 0xf0c9), ask: { splits: [1, 3] } },
  }],
  hints: [
    "The offset is the lowest bits. 16-byte blocks need 4 of them.",
    "64 bytes of 16-byte blocks is 4 lines. In 2 ways, that is 2 sets, so the index is 1 bit.",
    "The tag is everything above the index: shift the block number right by the index bits.",
  ],
  solution: "Offset = 4 bits, index = 1 bit, tag = the remaining 11 bits. 0x1A37: offset 0x7, block 0x1A3, index 1, tag 0xD1. 0xF0C9: offset 0x9, block 0xF0C, index 0, tag 0x786.",
  reference: { counts: {}, splits: { "1": { tag: 0xd1, index: 1, offset: 7 }, "3": { tag: 0x786, index: 0, offset: 9 } } },
};

const classify: Challenge<PredictCacheInput, PredictCacheSubmission> = {
  id: "cache-classify-misses", title: "Why did it miss?", type: "predict-cache", lab: "cache", concepts: ["miss-types", "associativity"],
  prompt: "A 2-way cache is 64 bytes with 16-byte blocks (2 sets). Predict the hits and the three kinds of miss. A miss is conflict if a fully associative cache of the same size would have hit. It is capacity if that cache would have missed too, and the block was seen before.",
  cases: [{
    id: "main", visibility: "public", label: "Twelve reads",
    input: {
      config: { size: 64, block: 16, ways: 2, policy: "lru" },
      trace: trace(0x00, 0x20, 0x40, 0x00, 0x20, 0x40, 0x10, 0x10, 0x30, 0x50, 0x70, 0x00),
      ask: { counts: ["hits", "compulsory", "conflict", "capacity"] },
    },
  }],
  hints: [
    "Blocks 0, 2 and 4 all map to set 0. Blocks 1, 3, 5 and 7 map to set 1.",
    "A first-ever use of a block is always a compulsory miss.",
    "For the last read, ask what a 4-line fully associative cache would hold after the reads before it.",
  ],
  solution: "7 different blocks are used, so 7 misses are compulsory. Blocks 0, 2 and 4 take turns in a 2-way set, so each is evicted just before it is needed again: 3 conflict misses, because 4 lines would hold all three. The repeated 0x10 is the only hit. The last read of 0x00 misses in both the real and the fully associative cache, which by then holds only the 4 most recent blocks: 1 capacity miss.",
  reference: { counts: { hits: 1, compulsory: 7, conflict: 3, capacity: 1 }, splits: {} },
};

export const WAVE1 = [
  twosComplement, signedVsUnsigned, shifts, x0, roundtrip, arrayFill, branchCount, jalLink, faulty,
  predictHits, addressSplit, classify,
] as unknown as Challenge[];
