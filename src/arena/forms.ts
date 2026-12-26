import { BUG_KINDS, FAULT_IDS, PIPELINE_FAULT_IDS, type BugKind, type MemoryBugInput, type PredictMemoryInput, type ConfigureCacheInput, type ConfigurePipelineInput, type FindBugInput, type FindBugPipelineInput, type PredictCacheInput, type PredictInput, type PredictPipelineInput } from "../challenges/checkers";
import type { Case, Challenge, Verdict } from "../challenges";
import type { BranchPolicy } from "../labs/pipeline/engine";

/** Pure view logic for the Challenge Arena. No React here, so it can be tested without a browser. */

export interface Option { value: string; label: string }
export interface Field {
  key: string;
  label: string;
  kind: "text" | "select";
  options?: Option[];
  hint?: string;
}
export interface CaseView { code?: string; codeLabel?: string; /** Show a line number beside each line of code. */ numbered?: boolean; facts: string[] }

export const TYPE_LABEL: Record<string, string> = {
  "predict-cpu": "Predict the execution",
  "find-bug-cpu": "Find the bug",
  "configure-cache": "Configure the architecture",
  "predict-cache": "Predict the cache",
  "predict-pipeline": "Predict the pipeline",
  "find-bug-pipeline": "Find the pipeline bug",
  "configure-pipeline": "Configure the pipeline",
  "predict-memory": "Predict the memory",
  "find-bug-memory": "Find the memory bug",
};
export const LAB_LABEL: Record<string, string> = { cpu: "CPU", cache: "Cache", ram: "RAM", pipeline: "Pipeline", debugger: "Debugger" };

const FAULT_LABEL: Record<string, string> = {
  none: "No fault (healthy CPU)",
  "regwrite-stuck-low": "regWrite stuck at 0",
  "alusrc-stuck-low": "aluSrc stuck at 0",
  "memwrite-stuck-low": "memWrite stuck at 0",
  "memtoreg-stuck-low": "memToReg stuck at 0",
  "branch-inverted": "Branch condition inverted",
  "alu-sub-as-add": "ALU subtract acts as add",
};

const PIPELINE_FAULT_LABEL: Record<string, string> = {
  none: "No fault (healthy pipeline)",
  "no-forward-exmem": "No forwarding from EX/MEM",
  "no-forward-memwb": "No forwarding from MEM/WB",
  "no-load-use-stall": "No load-use stall",
  "no-flush": "A taken branch does not flush",
};
const BUG_LABEL: Record<BugKind, string> = {
  "use-after-free": "Use after free",
  "double-free": "Double free",
  "heap-overflow": "Heap buffer overflow",
  "array-overflow": "Array overflow",
  "null-deref": "Null pointer dereference",
  leak: "Memory leak",
};

const PIPE_COUNT_LABEL: Record<string, string> = { cycles: "Total cycles", retired: "Instructions retired", stalls: "Stall cycles", squashed: "Squashed instructions", mispredicts: "Mispredicted branches" };
const BRANCH_ORDER: BranchPolicy[] = ["stall", "not-taken", "1-bit", "2-bit"];
const BRANCH_LABEL: Record<string, string> = { stall: "Stall until resolved", "not-taken": "Predict not taken", "1-bit": "1-bit predictor", "2-bit": "2-bit predictor" };
const PIPELINE_FIELDS: Record<string, Field> = {
  forwarding: { key: "forwarding", label: "Forwarding", kind: "select", options: [{ value: "", label: "Choose on or off" }, { value: "on", label: "On" }, { value: "off", label: "Off" }] },
  branch: { key: "branch", label: "Branch handling", kind: "select", options: [{ value: "", label: "Choose a policy" }, ...BRANCH_ORDER.map((b) => ({ value: b, label: BRANCH_LABEL[b] }))] },
};
const GOAL_LABEL: Record<string, string> = { maxCycles: "cycles", maxStalls: "stall cycles", maxSquashed: "squashed instructions", maxMispredicts: "mispredicted branches" };

const COUNT_LABEL: Record<string, string> = { hits: "Hits", misses: "Misses", compulsory: "Compulsory misses", conflict: "Conflict misses", capacity: "Capacity misses" };

const CACHE_FIELDS: Record<string, Field> = {
  size: { key: "size", label: "Cache size (bytes)", kind: "text", hint: "A power of two, for example 64" },
  block: { key: "block", label: "Block size (bytes)", kind: "text", hint: "A power of two, for example 16" },
  ways: { key: "ways", label: "Ways", kind: "text", hint: "1 is direct-mapped. 0 is fully associative." },
  policy: {
    key: "policy", label: "Replacement policy", kind: "select",
    options: [{ value: "", label: "Choose a policy" }, { value: "lru", label: "LRU" }, { value: "fifo", label: "FIFO" }, { value: "random", label: "Random" }],
  },
  write: {
    key: "write", label: "Write policy", kind: "select",
    options: [{ value: "", label: "Choose a write policy" }, { value: "back", label: "Write-back" }, { value: "through", label: "Write-through" }],
  },
  allocate: {
    key: "allocate", label: "On a write miss", kind: "select",
    options: [{ value: "", label: "Choose what happens" }, { value: "write-allocate", label: "Write-allocate (fetch the block)" }, { value: "no-write-allocate", label: "No-write-allocate (write to memory)" }],
  },
};

export function fieldsFor(c: Challenge): Field[] {
  switch (c.type) {
    case "predict-cpu": {
      const input = c.cases[0].input as PredictInput;
      return [
        ...input.ask.regs.map((r): Field => ({ key: `reg:${r}`, label: `x${r}`, kind: "text", hint: "Decimal or 0x hex" })),
        ...(input.ask.mem ?? []).map((w): Field => ({ key: `mem:${w}`, label: `Data memory word ${w}`, kind: "text", hint: "Decimal or 0x hex" })),
      ];
    }
    case "predict-cache": {
      const input = c.cases[0].input as PredictCacheInput;
      const counts = (input.ask.counts ?? []).map((k): Field => ({ key: `count:${k}`, label: COUNT_LABEL[k], kind: "text", hint: "A whole number" }));
      const splits = (input.ask.splits ?? []).flatMap((pos) =>
        (["tag", "index", "offset"] as const).map((part): Field => ({ key: `split:${pos}:${part}`, label: `Read ${pos}: ${part}`, kind: "text", hint: "Decimal or 0x hex" })));
      return [...counts, ...splits];
    }
    case "find-bug-cpu":
      return [{
        key: "fault", label: "Which fault explains the result?", kind: "select",
        options: [{ value: "", label: "Choose a fault" }, ...FAULT_IDS.map((f) => ({ value: f, label: FAULT_LABEL[f] }))],
      }];
    case "configure-cache": {
      const free = new Set(c.cases.flatMap((k) => (k.input as ConfigureCacheInput).free));
      return ["size", "block", "ways", "policy", "write", "allocate"].filter((k) => free.has(k as never)).map((k) => CACHE_FIELDS[k]);
    }
    case "predict-pipeline": {
      const input = c.cases[0].input as PredictPipelineInput;
      return input.ask.counts.map((k): Field => ({ key: `count:${k}`, label: PIPE_COUNT_LABEL[k], kind: "text", hint: "A whole number" }));
    }
    case "find-bug-pipeline":
      return [{
        key: "fault", label: "Which fault explains the result?", kind: "select",
        options: [{ value: "", label: "Choose a fault" }, ...PIPELINE_FAULT_IDS.map((f) => ({ value: f, label: PIPELINE_FAULT_LABEL[f] }))],
      }];
    case "configure-pipeline": {
      const free = new Set(c.cases.flatMap((k) => (k.input as ConfigurePipelineInput).free));
      return ["forwarding", "branch"].filter((k) => free.has(k as never)).map((k) => PIPELINE_FIELDS[k]);
    }
    case "predict-memory":
      return (c.cases[0].input as PredictMemoryInput).ask.map((a): Field => ({ key: a.key, label: a.label, kind: "text", hint: "A whole number" }));
    case "find-bug-memory":
      return [
        { key: "line", label: "Line of the bug", kind: "text", hint: "A line number from the program" },
        { key: "kind", label: "Kind of bug", kind: "select", options: [{ value: "", label: "Choose a kind" }, ...BUG_KINDS.map((k) => ({ value: k, label: BUG_LABEL[k] }))] },
      ];
    default:
      return [];
  }
}

/** Turn what the learner typed into the raw submission the checker expects. Empty fields are left out. */
export function toSubmission(c: Challenge, values: Record<string, string>): unknown {
  const v = (k: string) => (values[k] ?? "").trim();
  switch (c.type) {
    case "predict-cpu": {
      const regs: Record<string, string> = {}, mem: Record<string, string> = {};
      for (const [k, val] of Object.entries(values)) {
        if (!val.trim()) continue;
        if (k.startsWith("reg:")) regs[k.slice(4)] = val.trim();
        if (k.startsWith("mem:")) mem[k.slice(4)] = val.trim();
      }
      return { regs, mem };
    }
    case "predict-cache": {
      const counts: Record<string, string> = {}, splits: Record<string, Record<string, string>> = {};
      for (const [k, val] of Object.entries(values)) {
        if (!val.trim()) continue;
        const parts = k.split(":");
        if (parts[0] === "count") counts[parts[1]] = val.trim();
        if (parts[0] === "split") (splits[parts[1]] ??= {})[parts[2]] = val.trim();
      }
      return { counts, splits };
    }
    case "predict-pipeline": {
      const counts: Record<string, string> = {};
      for (const [k, val] of Object.entries(values)) if (k.startsWith("count:") && val.trim()) counts[k.slice(6)] = val.trim();
      return { counts };
    }
    case "find-bug-cpu":
    case "find-bug-pipeline":
      return { fault: v("fault") };
    case "configure-pipeline": {
      const out: Record<string, string> = {};
      for (const f of fieldsFor(c)) if (v(f.key)) out[f.key] = v(f.key);
      return out;
    }
    case "configure-cache": {
      const out: Record<string, string> = {};
      for (const f of fieldsFor(c)) if (v(f.key)) out[f.key] = v(f.key);
      return out;
    }
    case "predict-memory": {
      const out: Record<string, string> = {};
      for (const f of fieldsFor(c)) if (v(f.key)) out[f.key] = v(f.key);
      return { values: out };
    }
    case "find-bug-memory":
      return { line: v("line"), kind: v("kind") };
    default:
      return values;
  }
}

const list = (vals: Record<string, number>, name: (k: string) => string) =>
  Object.entries(vals).map(([k, n]) => `${name(k)} = ${n}`).join(", ");

const FIXED_LABEL: Record<string, (v: unknown) => string> = {
  block: (v) => `block size ${v} B`,
  policy: (v) => `replacement ${String(v).toUpperCase()}`,
  write: (v) => `write-${v}`,
  allocate: (v) => String(v),
  hitTime: (v) => `hit time ${v} cycle(s)`,
  missPenalty: (v) => `miss penalty ${v} cycles`,
  size: (v) => `size ${v} B`,
  ways: (v) => (v === 0 ? "fully associative" : `${v}-way`),
};

/** What to show the learner for one case. Hidden cases return null: the page shows only their label. */
export function caseView(c: Challenge, k: Case): CaseView | null {
  if (k.visibility === "hidden") return null;
  switch (c.type) {
    case "predict-cpu": {
      const i = k.input as PredictInput;
      const facts = ["All registers and memory start at 0."];
      if (i.fault && i.fault !== "none") facts.push(`Fault active: ${FAULT_LABEL[i.fault]}.`);
      return { codeLabel: "Program", code: i.program, facts };
    }
    case "find-bug-cpu": {
      const i = k.input as FindBugInput;
      const parts = [list(i.observed.regs, (r) => `x${r}`), list(i.observed.mem ?? {}, (w) => `mem[${w}]`)].filter(Boolean);
      return { codeLabel: "Program", code: i.program, facts: [`Final values on the faulty CPU: ${parts.join(", ")}.`] };
    }
    case "predict-pipeline": {
      const i = k.input as PredictPipelineInput;
      return {
        codeLabel: "Program",
        code: i.program,
        facts: ["All registers and memory start at 0.", `Forwarding is ${i.setup.forwarding ? "on" : "off"}. Branch handling: ${BRANCH_LABEL[i.setup.branch].toLowerCase()}. Branches resolve in EX.`],
      };
    }
    case "find-bug-pipeline": {
      const i = k.input as FindBugPipelineInput;
      const parts = [list(i.observed.regs, (r) => `x${r}`), list(i.observed.mem ?? {}, (w) => `mem[${w}]`)].filter(Boolean);
      return {
        codeLabel: "Program",
        code: i.program,
        facts: [`Final values on the faulty pipeline: ${parts.join(", ")}.`, `Forwarding and hazard detection are on, apart from the fault. Branch handling: ${BRANCH_LABEL[i.branch ?? "not-taken"].toLowerCase()}.`],
      };
    }
    case "configure-pipeline": {
      const i = k.input as ConfigurePipelineInput;
      const goal = Object.entries(i.goal).map(([key, n]) => `${GOAL_LABEL[key]} at most ${n}`).join(" and ");
      const fixed = [
        i.fixed.forwarding === undefined ? "" : `forwarding ${i.fixed.forwarding ? "on" : "off"}`,
        i.fixed.branch === undefined ? "" : BRANCH_LABEL[i.fixed.branch].toLowerCase(),
      ].filter(Boolean);
      return {
        codeLabel: "Program",
        code: i.program,
        facts: [`Goal: ${goal}.`, `You choose: ${i.free.join(", ")}.`, ...(fixed.length ? [`Fixed: ${fixed.join(", ")}.`] : [])],
      };
    }
    case "predict-cache": {
      const i = k.input as PredictCacheInput;
      const lines = i.trace.split("\n").filter(Boolean).map((l, n) => `${String(n + 1).padStart(2)}. ${l}`).join("\n");
      const c = i.config;
      const shape = [c.size !== undefined ? `${c.size} B` : "", c.ways === undefined ? "" : c.ways === 0 ? "fully associative" : c.ways === 1 ? "direct-mapped" : `${c.ways}-way`, c.block !== undefined ? `${c.block} B blocks` : "", c.policy ? c.policy.toUpperCase() : ""].filter(Boolean).join(", ");
      return { codeLabel: "Reads, numbered in order", code: lines, facts: [`Cache: ${shape}. Addresses are 16 bits.`] };
    }
    case "configure-cache": {
      const i = k.input as ConfigureCacheInput;
      const goal = [
        i.goal.minHits !== undefined ? `at least ${i.goal.minHits} hits` : "",
        i.goal.maxMisses !== undefined ? `at most ${i.goal.maxMisses} misses` : "",
        i.goal.maxMemWrites !== undefined ? `at most ${i.goal.maxMemWrites} memory writes` : "",
        i.goal.maxAmat !== undefined ? `AMAT at most ${i.goal.maxAmat}` : "",
      ].filter(Boolean).join(" and ");
      const fixed = Object.entries(i.fixed ?? {}).map(([key, val]) => (FIXED_LABEL[key] ?? (() => `${key} ${val}`))(val));
      return {
        codeLabel: "Access trace (R is a read)",
        code: i.trace,
        facts: [`Goal: ${goal}.`, `Size budget: ${i.maxSize} B.`, `You choose: ${i.free.join(", ")}.`, ...(fixed.length ? [`Fixed: ${fixed.join(", ")}.`] : [])],
      };
    }
    case "predict-memory": {
      const i = k.input as PredictMemoryInput;
      return { codeLabel: "C program", code: i.source, numbered: true, facts: [`Give the values when line ${i.line} is reached, before it runs.`] };
    }
    case "find-bug-memory":
      return { codeLabel: "C program", code: (k.input as MemoryBugInput).source, numbered: true, facts: [] };
    default:
      return { facts: [] };
  }
}

export function verdictSummary(v: Verdict): string {
  if (v.error) return v.error;
  const hidden = v.hiddenTotal ? ` and ${v.hiddenPassed} of ${v.hiddenTotal} hidden` : "";
  const head = v.passed ? "Passed." : "Not yet.";
  return `${head} ${v.publicPassed} of ${v.publicTotal} visible${hidden} cases passed.`;
}

export type Status = "new" | "tried" | "passed";
export const statusOf = (attempts: number, passed: boolean): Status => (passed ? "passed" : attempts > 0 ? "tried" : "new");
export const STATUS_LABEL: Record<Status, string> = { new: "Not started", tried: "In progress", passed: "Passed" };