import { compile } from "../../debugger/cc";
import type { VarInfo } from "../../debugger/vars";
import { addressOf } from "../../debugger/vars";
import { CODE_BASE } from "../../debugger/memmap";
import { Trace } from "../../debugger/trace";
import { read } from "../../debugger/view";
import type { Checker } from "../types";

/** Challenges answered from the debugger's machine: predict memory at a line, and find the memory bug. */

/** `blocks` and `bytes` count the live heap. `var` is an int variable of the running function, or a global. */
export type MemoryAsk = { key: string; label: string; kind: "blocks" | "bytes" | "var"; /** Only for `var`. */ name?: string };
export interface PredictMemoryInput { source: string; line: number; ask: MemoryAsk[] }
export interface PredictMemorySubmission { values: Record<string, number | string> }

export const BUG_KINDS = ["use-after-free", "double-free", "heap-overflow", "array-overflow", "null-deref", "leak"] as const;
export type BugKind = (typeof BUG_KINDS)[number];
export interface MemoryBugInput { source: string }
export interface MemoryBugSubmission { line: number | string; kind: string }

const whole = (raw: unknown, what: string): number => {
  const s = String(raw ?? "").trim(), n = Number(s);
  if (!s || !Number.isInteger(n)) throw new Error(`${what}: enter a whole number.`);
  return n;
};

/** The values when execution first reaches `line`, before that line runs. */
export function memoryAt({ source, line, ask }: PredictMemoryInput): Record<string, number> {
  const { program } = compile(source);
  const trace = new Trace(program), m = trace.machine;
  const here = () => program.srcLines[(m.pc - CODE_BASE) >> 2] ?? null;
  while (here() !== line) if (!trace.forward()) throw new Error(`Line ${line} is never reached.`);
  const live = m.leaks();
  return Object.fromEntries(ask.map((a) => {
    if (a.kind === "blocks") return [a.key, live.length];
    if (a.kind === "bytes") return [a.key, live.reduce((s, b) => s + b.size, 0)];
    const frame = m.frames().at(-1);
    const local = program.debug?.funcs.find((f) => f.name === frame?.func)?.vars.find((v: VarInfo) => v.name === a.name && m.pc >= v.from && m.pc < v.to);
    const v = local ?? program.debug?.globals.find((g) => g.name === a.name);
    if (!v) throw new Error(`No variable ${a.name ?? "(unnamed)"} at line ${line}.`);
    return [a.key, read(m, addressOf(v, frame?.fp ?? 0), 4) | 0];
  }));
}

/** The one memory bug of a run: the fault that stopped it, or else the first block never freed. */
export function findBug({ source }: MemoryBugInput): { line: number; kind: BugKind } {
  const { program } = compile(source);
  const trace = new Trace(program), m = trace.machine;
  trace.runToEnd();
  const kind = m.fault ? m.fault.kind : m.leaks().length ? "leak" : null;
  const line = m.fault ? program.srcLines[(m.pc - CODE_BASE) >> 2] : m.leaks()[0]?.allocLine;
  if (!kind || !(BUG_KINDS as readonly string[]).includes(kind) || !line) throw new Error("The program has no memory bug to find.");
  return { line, kind: kind as BugKind };
}

const problems = (run: () => unknown): string[] => {
  try { run(); return []; } catch (e) { return [e instanceof Error ? e.message : String(e)]; }
};

export const predictMemory: Checker<PredictMemoryInput, PredictMemorySubmission> = {
  type: "predict-memory",
  allowsHidden: false,
  maxCases: 1,
  parseSubmission(raw) {
    const values = (raw as PredictMemorySubmission | null)?.values;
    if (!values || !Object.keys(values).length) throw new Error("Enter your prediction first.");
    return { values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, whole(v, k)])) };
  },
  validateCase: (input) => problems(() => memoryAt(input)),
  check(input, { values }) {
    const actual = memoryAt(input);
    const show = (of: Record<string, number | string>) => input.ask.map((a) => `${a.label} = ${of[a.key] ?? "?"}`).join(", ");
    return { passed: input.ask.every((a) => values[a.key] === actual[a.key]), expected: show(actual), actual: show(values) };
  },
};

export const findMemoryBug: Checker<MemoryBugInput, MemoryBugSubmission> = {
  type: "find-bug-memory",
  allowsHidden: true,
  parseSubmission(raw) {
    const s = raw as MemoryBugSubmission | null;
    if (!s || !(BUG_KINDS as readonly string[]).includes(s.kind)) throw new Error("Choose the kind of bug.");
    return { line: whole(s.line, "Line"), kind: s.kind };
  },
  validateCase: (input) => problems(() => findBug(input)),
  check(input, { line, kind }) {
    const truth = findBug(input);
    return { passed: line === truth.line && kind === truth.kind, actual: `line ${line}, ${kind}` };
  },
};
