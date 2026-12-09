import { simulateCpu, simulatePipeline } from "../challenges/checkers";
import { parseValue, same32 } from "../challenges/checkers/util";
import { cacheEngine, DEFAULT_CONFIG, type CacheConfig } from "../labs/cache/cacheEngine";
import type { BranchPolicy } from "../labs/pipeline/engine";
import { hashSeed, int, mulberry32, pick, type Rng } from "./rng";

/**
 * Fresh practice examples for spaced revision. The numbers in the program are random (seeded), and the answer is always
 * produced by running the real engine, never worked out by hand here. A generator that cannot run its own program returns null.
 */

export interface FreshExample {
  generator: string;
  conceptId: string;
  /** One sentence: what the learner is asked. */
  prompt: string;
  /** What the machine is set to, in plain words. */
  setup: string;
  codeLabel: string;
  code: string;
  asks: { key: string; label: string }[];
  /** Produced by the engine. */
  answer: Record<string, number>;
}

type Gen = (r: Rng, conceptId: string) => FreshExample | null;

const BRANCH_WORDS: Record<BranchPolicy, string> = { stall: "stall until resolved", "not-taken": "predict not taken", "1-bit": "1-bit predictor", "2-bit": "2-bit predictor" };

const cpuArith: Gen = (r, conceptId) => {
  const a = int(r, -40, 40), b = int(r, 1, 30), k = int(r, 1, 3);
  const code = `li x1, ${a}\nli x2, ${b}\nadd x3, x1, x2\nsub x4, x1, x2\nslli x5, x1, ${k}`;
  const { state } = simulateCpu(code, "none");
  return {
    generator: "cpu-arith", conceptId,
    prompt: "Predict x3, x4 and x5 after the program runs.",
    setup: "A healthy single-cycle CPU. All registers start at 0.",
    codeLabel: "Program", code,
    asks: [{ key: "x3", label: "x3" }, { key: "x4", label: "x4" }, { key: "x5", label: "x5" }],
    answer: { x3: state.regs[3] | 0, x4: state.regs[4] | 0, x5: state.regs[5] | 0 },
  };
};

const cpuLoop: Gen = (r, conceptId) => {
  const n = int(r, 3, 7), s = int(r, 1, 4);
  const code = `li x1, 0\nli x2, ${n}\nloop: addi x1, x1, ${s}\naddi x2, x2, -1\nbne x2, x0, loop`;
  const { state } = simulateCpu(code, "none");
  return {
    generator: "cpu-loop", conceptId,
    prompt: "Predict x1 and x2 when the program stops.",
    setup: "A healthy single-cycle CPU. All registers start at 0.",
    codeLabel: "Program", code,
    asks: [{ key: "x1", label: "x1" }, { key: "x2", label: "x2" }],
    answer: { x1: state.regs[1] | 0, x2: state.regs[2] | 0 },
  };
};

const cpuMemory: Gen = (r, conceptId) => {
  const v1 = int(r, 1, 99), v2 = int(r, 1, 99);
  const code = `li x1, ${v1}\nli x2, ${v2}\nsw x1, 0(x0)\nsw x2, 4(x0)\nlw x3, 4(x0)\nlw x4, 0(x0)\nadd x5, x3, x4`;
  const { state } = simulateCpu(code, "none");
  return {
    generator: "cpu-memory", conceptId,
    prompt: "Predict x3, x4 and x5. Word 0 sits at byte address 0 and word 1 at byte address 4.",
    setup: "A healthy single-cycle CPU. All registers and memory start at 0.",
    codeLabel: "Program", code,
    asks: [{ key: "x3", label: "x3" }, { key: "x4", label: "x4" }, { key: "x5", label: "x5" }],
    answer: { x3: state.regs[3] | 0, x4: state.regs[4] | 0, x5: state.regs[5] | 0 },
  };
};

const cacheHits: Gen = (r, conceptId) => {
  const stride = pick(r, [4, 8, 16, 32]), n = int(r, 6, 10), ways = pick(r, [1, 2]);
  const addrs = [...Array.from({ length: n }, (_, i) => i * stride), ...Array.from({ length: n }, (_, i) => i * stride)];
  const code = addrs.map((a) => `R 0x${a.toString(16).toUpperCase().padStart(4, "0")}`).join("\n");
  const cfg: CacheConfig = { ...DEFAULT_CONFIG, size: 64, block: 16, ways, policy: "lru", source: code };
  let state = cacheEngine.init(cfg);
  for (let i = 0; i < addrs.length + 2; i++) { const s = cacheEngine.step(state); state = s.state; if (s.halted) break; }
  if (state.hits + state.misses !== addrs.length) return null;
  return {
    generator: "cache-hits", conceptId,
    prompt: `The ${n} addresses are read in order, then read again in the same order. Predict the hits and misses over all ${addrs.length} reads.`,
    setup: `64 B cache, 16 B blocks, ${ways === 1 ? "direct-mapped" : "2-way"}, LRU. The cache starts empty.`,
    codeLabel: "Reads, in order", code,
    asks: [{ key: "hits", label: "Hits" }, { key: "misses", label: "Misses" }],
    answer: { hits: state.hits, misses: state.misses },
  };
};

const pipeStalls: Gen = (r, conceptId) => {
  const forwarding = r() < 0.5, k = int(r, 3, 5), withLoad = r() < 0.5;
  const head = withLoad ? `li x1, ${int(r, 2, 9)}\nsw x1, 0(x0)\nlw x2, 0(x0)` : `addi x2, x0, ${int(r, 2, 9)}`;
  const chain = Array.from({ length: k }, (_, i) => `add x${i + 3}, x${i + 2}, x${i + 2}`).join("\n");
  const code = `${head}\n${chain}`;
  const run = simulatePipeline({ source: code, forwarding, branch: "not-taken", hazardDetection: true, fault: "none" });
  if (run.state.error || !run.finished) return null;
  return {
    generator: "pipe-stalls", conceptId,
    prompt: "Every add uses the result of the instruction right before it. Predict the stall cycles and the total cycles.",
    setup: `Five-stage pipeline, forwarding ${forwarding ? "on" : "off"}, branches predicted not taken. Branches resolve in EX.`,
    codeLabel: "Program", code,
    asks: [{ key: "stalls", label: "Stall cycles" }, { key: "cycles", label: "Total cycles" }],
    answer: { stalls: run.state.stats.stalls, cycles: run.state.cycle },
  };
};

const pipeBranches: Gen = (r, conceptId) => {
  const n = int(r, 3, 8), branch = pick(r, ["not-taken", "1-bit", "2-bit"] as const);
  const code = `li   x1, 0\nli   x2, ${n}\nloop: addi x1, x1, 1\nbne  x1, x2, loop\nnop\nnop`;
  const run = simulatePipeline({ source: code, forwarding: true, branch, hazardDetection: true, fault: "none" });
  if (run.state.error || !run.finished) return null;
  return {
    generator: "pipe-branches", conceptId,
    prompt: "Predict the mispredicted branches and the total cycles.",
    setup: `Five-stage pipeline, forwarding on, branch handling: ${BRANCH_WORDS[branch]}. Branches resolve in EX. A branch the predictor has never seen is predicted not taken.`,
    codeLabel: "Program", code,
    asks: [{ key: "mispredicts", label: "Mispredicted branches" }, { key: "cycles", label: "Total cycles" }],
    answer: { mispredicts: run.state.stats.mispredicts, cycles: run.state.cycle },
  };
};

const GENERATORS: Record<string, Gen> = {
  "binary-representation": cpuArith, "twos-complement": cpuArith, registers: cpuArith, alu: cpuArith,
  "memory-access": cpuMemory, branches: cpuLoop,
  locality: cacheHits, "cache-mapping": cacheHits, associativity: cacheHits, replacement: cacheHits, "miss-types": cacheHits,
  pipelining: pipeStalls, "data-hazards": pipeStalls, forwarding: pipeStalls,
  "control-hazards": pipeBranches, "branch-prediction": pipeBranches,
};

export const hasExample = (conceptId: string): boolean => conceptId in GENERATORS;

/** A fresh example for a concept, or null when the concept has no generator yet. The same seed gives the same example. */
export function makeExample(conceptId: string, seed: number | string): FreshExample | null {
  const gen = GENERATORS[conceptId];
  if (!gen) return null;
  return gen(mulberry32(typeof seed === "number" ? seed : hashSeed(seed)), conceptId);
}

export interface ExampleResult { correct: boolean; wrong: string[]; error?: string }

/** Compare what the learner typed (decimal or 0x hex) with the engine's answer. An empty or unreadable field is an error, not a wrong answer. */
export function checkExample(ex: FreshExample, typed: Record<string, string>): ExampleResult {
  const wrong: string[] = [];
  for (const a of ex.asks) {
    const raw = (typed[a.key] ?? "").trim();
    if (!raw) return { correct: false, wrong: [], error: `Fill in ${a.label}.` };
    let got: number;
    try { got = parseValue(raw, a.label); } catch (e) { return { correct: false, wrong: [], error: e instanceof Error ? e.message : String(e) }; }
    if (!same32(got, ex.answer[a.key])) wrong.push(a.key);
  }
  return { correct: wrong.length === 0, wrong };
}
