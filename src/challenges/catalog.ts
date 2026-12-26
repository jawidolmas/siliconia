import { observeFault, type ConfigureCacheInput, type ConfigureCacheSubmission, type FindBugInput, type FindBugSubmission, type PredictInput, type PredictSubmission } from "./checkers";
import { WAVE1 } from "./catalog-wave1";
import { WAVE2 } from "./catalog-wave2";
import { WAVE3 } from "./catalog-wave3";
import { WAVE4_PIPELINE } from "./catalog-wave4";
import { WAVE5_DEBUGGER } from "./catalog-wave5";
import type { Challenge } from "./types";

/** Starter challenges, one per type. The full set comes in a later step. Every `reference` is run by the test suite. */

const loop = `li x1, 0
li x2, 4
loop: add x1, x1, x2
addi x2, x2, -1
bne x2, x0, loop`;

const predictSumLoop: Challenge<PredictInput, PredictSubmission> = {
  id: "predict-sum-loop",
  title: "Predict the loop",
  type: "predict-cpu",
  lab: "cpu",
  concepts: ["registers", "alu", "branches"],
  prompt: "This program adds a counter into x1 while the counter counts down to zero. Predict the final values of x1 and x2 before you run anything.",
  cases: [{ id: "main", visibility: "public", label: "Loop program", input: { program: loop, ask: { regs: [1, 2] } } }],
  hints: [
    "Write down x1 and x2 after each pass through the loop.",
    "The loop stops when bne sees x2 equal to x0, which is always 0.",
    "x1 collects 4, then 3, then 2, then 1.",
  ],
  solution: "x1 = 4 + 3 + 2 + 1 = 10. The counter x2 is decremented before the branch tests it, so the loop ends when x2 reaches 0.",
  reference: { regs: { "1": 10, "2": 0 }, mem: {} },
};

const jalProgram = (rd: number, a: number, b: number) => `jal x${rd}, 8\nli x${a}, 7\nli x${b}, 9`;
const findBugSignal: Challenge<FindBugInput, FindBugSubmission> = {
  id: "find-bug-which-signal",
  title: "Which control signal is broken?",
  type: "find-bug-cpu",
  lab: "cpu",
  concepts: ["control-signals", "debugging"],
  prompt: "A CPU runs the program and ends with the registers shown. A healthy CPU would end differently. Name the fault that explains it. Your answer is checked by running the program with the fault you choose.",
  cases: [
    { id: "seen", visibility: "public", label: "Observed run", input: { program: jalProgram(1, 2, 3), observed: observeFault(jalProgram(1, 2, 3), "alusrc-stuck-low", [1, 2, 3]) } },
    { id: "hidden-1", visibility: "hidden", label: "Hidden case 1", input: { program: jalProgram(5, 6, 7), observed: observeFault(jalProgram(5, 6, 7), "alusrc-stuck-low", [5, 6, 7]) } },
  ],
  hints: [
    "Run the same program on a healthy CPU in the lab and compare registers.",
    "Something was written into x1, so the write-back path works.",
    "Look at what the immediate instructions did to their destination registers.",
  ],
  solution: "jal still wrote its return address (x1 = 4), so regWrite is fine. The li instructions wrote nothing useful, because with aluSrc stuck at 0 the ALU reads a register instead of the immediate.",
  reference: { fault: "alusrc-stuck-low" },
};

const pingPong = (a: number, b: number) =>
  Array.from({ length: 4 }, () => `R 0x${a.toString(16).padStart(4, "0")}\nR 0x${b.toString(16).padStart(4, "0")}`).join("\n");
const goal = { minHits: 6 };
const fit = (trace: string): ConfigureCacheInput => ({
  trace, free: ["size", "ways"], fixed: { block: 16, policy: "lru", hitTime: 1, missPenalty: 100 }, maxSize: 128, goal,
});
const cacheFit: Challenge<ConfigureCacheInput, ConfigureCacheSubmission> = {
  id: "cache-fit-two-blocks",
  title: "Two blocks, one budget",
  type: "configure-cache",
  lab: "cache",
  concepts: ["cache-mapping", "associativity"],
  prompt: "Two addresses are read in turn, four times each. Choose a cache size and number of ways so that at least 6 of the 8 reads hit. The cache may not be larger than 128 bytes. Blocks are 16 bytes and replacement is LRU. Your answer is also tried on traces you cannot see.",
  cases: [
    { id: "seen", visibility: "public", label: "Alternating 0x0000 and 0x0080", input: fit(pingPong(0x0000, 0x0080)) },
    { id: "hidden-1", visibility: "hidden", label: "Hidden case 1", input: fit(pingPong(0x0200, 0x0280)) },
  ],
  hints: [
    "Run the trace in the cache lab with a direct-mapped 128 B cache. Look at which set each address uses.",
    "In a direct-mapped cache both addresses share one line, so they keep evicting each other.",
    "You cannot make the cache bigger. Change how many lines a set has.",
  ],
  solution: "With 128 B and 16 B blocks there are 8 lines. Direct-mapped, both addresses use set 0 and conflict every time. With 2 ways, both blocks fit in set 0, so only the 2 first reads miss and 6 reads hit.",
  reference: { size: 128, ways: 2 },
};

export const CATALOG = [predictSumLoop, ...WAVE1.slice(0, 9), findBugSignal, ...WAVE2, cacheFit, ...WAVE3, ...WAVE1.slice(9), ...WAVE4_PIPELINE, ...WAVE5_DEBUGGER] as unknown as Challenge[];