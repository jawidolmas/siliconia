import type { ConfigureCacheInput, ConfigureCacheSubmission } from "./checkers";
import type { Challenge } from "./types";

/**
 * Wave 3: configure the cache (catalog 18 to 22). Challenges 17, 23, 24 and 25 live in the other files.
 * Every `reference` is run by the test suite. Where a plausible wrong answer fits the shown trace,
 * `wave3.test.ts` proves it fails a hidden one.
 */

const rd = (a: number) => `R 0x${a.toString(16).toUpperCase().padStart(4, "0")}`;
const wr = (a: number) => `W 0x${a.toString(16).toUpperCase().padStart(4, "0")}`;
const reads = (...a: number[]) => a.map(rd).join("\n");
const repeat = (a: number[], n: number) => Array.from({ length: n }, () => a).flat();

type Setup = Pick<ConfigureCacheInput, "free" | "fixed" | "maxSize" | "goal">;
const configure = (
  id: string, title: string, concepts: string[], prompt: string, setup: Setup,
  pub: { label: string; trace: string; goal?: Setup["goal"] }, hidden: { trace: string; goal?: Setup["goal"] }[],
  reference: ConfigureCacheSubmission, hints: string[], solution: string,
): Challenge<ConfigureCacheInput, ConfigureCacheSubmission> => ({
  id, title, type: "configure-cache", lab: "cache", concepts, prompt, hints, solution, reference,
  cases: [
    { id: "seen", visibility: "public", label: pub.label, input: { ...setup, trace: pub.trace, goal: pub.goal ?? setup.goal } },
    ...hidden.map((h, i) => ({ id: `hidden-${i + 1}`, visibility: "hidden" as const, label: `Hidden case ${i + 1}`, input: { ...setup, trace: h.trace, goal: h.goal ?? setup.goal } })),
  ],
});

const strideArray = configure(
  "cache-stride-array", "Pick the block size", ["locality", "cache-mapping"],
  "A loop reads an array one word at a time. Choose the block size that keeps the misses within the goal. The cache is 128 bytes and direct-mapped. Your answer is also tried on a trace you cannot see.",
  { free: ["block"], fixed: { size: 128, ways: 1, policy: "lru" }, maxSize: 128, goal: { maxMisses: 4 } },
  { label: "Sixteen words in a row", trace: reads(...Array.from({ length: 16 }, (_, i) => i * 4)) },
  [{ trace: reads(...Array.from({ length: 8 }, (_, i) => [i * 4, 0x140 + i * 4]).flat()) }],
  { block: 16 },
  [
    "Run the trace in the cache lab with the smallest block size and see which reads miss.",
    "A miss loads a whole block. How many consecutive words does a block of 8 bytes hold? A block of 16?",
    "Bigger is not always better. A 128-byte cache with 128-byte blocks has only one line. Think about a program that uses two arrays.",
  ],
  "Each miss brings in a whole block, so a 16-byte block serves four consecutive words and 16 reads cost 4 misses. Blocks of 8 bytes or less give 8 misses or more. A block of 128 bytes also passes the first trace, but it leaves the cache with one line, so two arrays far apart evict each other on every read. A block between 16 and 64 bytes meets both traces.",
);

const minimizeAmat = configure(
  "cache-minimize-amat", "Meet the AMAT goal", ["amat", "associativity"],
  "A loop touches six blocks again and again, and some of them compete for the same set. Choose the cache size and the number of ways so that the average access time is at most 26 cycles. The cache may not be larger than 128 bytes. Blocks are 16 bytes, replacement is LRU, a hit takes 1 cycle and a miss costs 100 more. Your answer is also tried on a trace you cannot see.",
  { free: ["size", "ways"], fixed: { block: 16, policy: "lru", hitTime: 1, missPenalty: 100 }, maxSize: 128, goal: { maxAmat: 26 } },
  { label: "Six blocks, four rounds", trace: reads(...repeat([0x0000, 0x0080, 0x0010, 0x0090, 0x0020, 0x00a0], 4)) },
  [{ trace: reads(...repeat([0x0000, 0x0080, 0x0100, 0x0010, 0x0090, 0x0110], 4)) }],
  { size: 128, ways: 4 },
  [
    "Count the different blocks the trace uses. The cache needs at least that many lines.",
    "A direct-mapped cache gives blocks with the same index one line between them. Look at which addresses share an index.",
    "A choice that is just enough for the shown trace may not be enough for a trace you cannot see. LRU also does badly when a set is one block too small for a loop.",
  ],
  "Six blocks need at least six lines, so a 64-byte cache with 4 lines is too small and misses almost every time. In a 128-byte cache with 8 lines, direct-mapped makes pairs of blocks share a line. Two ways fix those pairs, but the unseen trace has three blocks per set, and LRU with only 2 ways evicts each block just before it is used again. With 4 or more ways only the 6 first reads miss, so AMAT = 1 + 0.25 x 100 = 26.",
);

const killConflicts = configure(
  "cache-kill-conflicts", "No conflict misses", ["miss-types", "associativity"],
  "The cache is 128 bytes with 16-byte blocks, but you may change the number of ways. Make every miss a compulsory one: the number of misses must equal the number of different blocks the trace reads. Your answer is also tried on a trace you cannot see.",
  { free: ["ways"], fixed: { size: 128, block: 16, policy: "lru" }, maxSize: 128, goal: { maxMisses: 4 } },
  { label: "Four blocks, three rounds", trace: reads(...repeat([0x0000, 0x0080, 0x0010, 0x0090], 3)) },
  [{ trace: reads(...repeat([0x0040, 0x00c0, 0x0050, 0x00d0], 3)) }],
  { ways: 2 },
  [
    "Run it direct-mapped and look at the miss types in the lab. The Inspector counts them.",
    "Find out which addresses share an index. Those are the ones that fight over a line.",
    "You cannot change the size or the block size. What else makes room for two blocks in one set?",
  ],
  "The trace reads 4 different blocks, so 4 misses is the least possible and every one is compulsory. Direct-mapped, 0x0000 and 0x0080 share set 0 and evict each other on every round, and 0x0010 and 0x0090 do the same in set 1, which gives 12 misses. With 2 ways each set holds both of its blocks, so only the first 4 reads miss. More ways also work.",
);

const policy = configure(
  "cache-policy-lru-vs-fifo", "Keep the hot block", ["replacement"],
  "A cache of four lines is fully associative. One block is read again and again while new blocks keep arriving. Choose the replacement policy that keeps the misses within the goal. Your answer is also tried on a trace you cannot see.",
  { free: ["policy"], fixed: { size: 64, block: 16, ways: 0 }, maxSize: 64, goal: { maxMisses: 5 } },
  { label: "One hot block", trace: reads(0x00, 0x10, 0x20, 0x30, 0x00, 0x40, 0x00) },
  [{ trace: reads(0x00, 0x10, 0x20, 0x30, 0x00, 0x40, 0x00, 0x50, 0x00, 0x60, 0x00), goal: { maxMisses: 7 } }],
  { policy: "lru" },
  [
    "Run the trace once with each policy in the lab and compare the misses.",
    "Find the block that is read several times. Which policy evicts it, and when?",
    "Two policies may tie on the shown trace. A trace you cannot see is there to tell them apart.",
  ],
  "LRU evicts the block that was used longest ago, so the block that is read again and again stays in the cache. FIFO evicts the block that arrived first, and that is the hot block, so it misses again. Random can match LRU on a short trace by luck, but on the longer unseen trace it loses the hot block too. LRU gives the fewest misses on both.",
);

const writePolicy = configure(
  "cache-write-policy", "Fewest writes to memory", ["write-policy"],
  "A program updates the same few bytes again and again. Choose how the cache handles writes so that no write reaches memory during the trace. The cache is 64 bytes, direct-mapped, with 16-byte blocks. Your answer is also tried on a trace you cannot see.",
  { free: ["write", "allocate"], fixed: { size: 64, block: 16, ways: 1, policy: "lru" }, maxSize: 64, goal: { maxMemWrites: 0 } },
  { label: "Read, then three writes", trace: [rd(0x40), wr(0x40), wr(0x44), wr(0x48)].join("\n") },
  [{ trace: [wr(0x100), wr(0x100), wr(0x104), rd(0x100)].join("\n") }],
  { write: "back", allocate: "write-allocate" },
  [
    "Run the trace with write-through and count the writes to memory in the Inspector.",
    "Write-back delays the memory write until a dirty line is evicted. Is anything evicted in this trace?",
    "The shown trace reads the block before it writes. Think about what the cache does when a write misses.",
  ],
  "Write-through sends every write to memory, so it fails both traces. Write-back keeps the write in the cache and marks the line dirty, and memory is updated only when that line is evicted, which never happens here. With no-write-allocate, a write that misses goes straight to memory. In the shown trace the read has already cached the block, so that looks harmless, but in the unseen trace the first writes miss and each one reaches memory.",
);

export const WAVE3 = [strideArray, minimizeAmat, killConflicts, policy, writePolicy];