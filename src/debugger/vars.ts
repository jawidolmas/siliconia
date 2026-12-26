/**
 * What the compiler knows about variables, and how to turn an address back into a name. The compiler records every
 * variable's type, place and scope; the machine records which frames are live. Nothing here is guessed from memory.
 */
import { sizeOf, typeName, type Type } from "./cc/types";
import { ARRAY_GUARD } from "./memmap";

export interface VarInfo {
  name: string;
  type: Type;
  /** C line of the declaration. */
  line: number;
  kind: "global" | "param" | "local";
  /** The address of a global, or the offset from the frame pointer (s0) of a parameter or local. */
  at: number;
  /** Instruction addresses where a parameter or local is in scope: from `from` up to, not including, `to`. */
  from: number;
  to: number;
}

export interface FuncInfo {
  name: string;
  /** Address of the instruction that sets s0: the frame exists once it has run. */
  frameAt: number;
  /** Address of the first instruction after the parameters are stored. */
  bodyAt: number;
  /** Address of the instruction that gives the frame back. */
  leaveAt: number;
  vars: VarInfo[];
}

export interface DebugInfo { globals: VarInfo[]; funcs: FuncInfo[] }

/** A live stack frame. `callPc` is the instruction that made the call. */
export interface Frame { func: string; fp: number; callPc: number }

/** What an address is, in the program's own terms. */
export interface Place {
  /** For example `x`, `a[2]`, `saved return address of main`. */
  label: string;
  kind: "global" | "param" | "local" | "guard" | "saved";
  /** The function that owns a parameter, local or saved register. */
  func?: string;
  variable?: VarInfo;
}

export const addressOf = (v: VarInfo, fp: number): number => (v.kind === "global" ? v.at : fp + v.at);

/** `a` is an array of `int`: "int[3] a". */
export const declare = (v: VarInfo): string => (v.type.k === "ptr" && v.type.ref ? `${typeName(v.type.to)} &${v.name}` : `${typeName(v.type)} ${v.name}`);

/** An array and the address it starts at, for bounds checking. */
export interface Span { v: VarInfo; func?: string; start: number; size: number }

export function arraySpans(info: DebugInfo, frames: readonly Frame[]): Span[] {
  const spans: Span[] = [];
  for (const v of info.globals) if (v.type.k === "array") spans.push({ v, start: v.at, size: sizeOf(v.type) });
  for (const f of frames) {
    const fn = info.funcs.find((x) => x.name === f.func);
    for (const v of fn?.vars ?? []) if (v.type.k === "array") spans.push({ v, func: f.func, start: f.fp + v.at, size: sizeOf(v.type) });
  }
  return spans;
}

/** The array whose guard space the access touches, choosing the nearer one between two arrays. Null when it is clear. */
export function guardHit(spans: readonly Span[], addr: number, size: number): Span | null {
  let best: Span | null = null, bestDist = Infinity;
  for (const s of spans) {
    const end = s.start + s.size, top = s.start + ((s.size + 3) & ~3) + ARRAY_GUARD;
    const low = addr < s.start && addr + size > s.start - ARRAY_GUARD;
    const high = addr + size > end && addr < top;
    if (!low && !high) continue;
    const dist = low ? s.start - addr : addr - end + 1;
    if (dist < bestDist) { best = s; bestDist = dist; }
  }
  return best;
}

/** The message for an access outside an array, or null when the access is inside it. */
export function boundsMessage(v: VarInfo, func: string | undefined, start: number, addr: number, size: number, write: boolean): { kind: "array-overflow" | "array-underflow"; message: string } | null {
  const total = sizeOf(v.type), end = start + total;
  if (addr >= start && addr + size <= end) return null;
  const under = addr < start;
  const by = under ? start - addr : addr + size - end;
  const where = func ? `the local array "${v.name}" of ${func}` : `the global array "${v.name}"`;
  const hex = "0x" + (addr >>> 0).toString(16).padStart(8, "0");
  return {
    kind: under ? "array-underflow" : "array-overflow",
    message: `${func ? "Stack" : "Global"} buffer ${under ? "underflow" : "overflow"}: ${write ? "store" : "load"} of ${size} byte${size === 1 ? "" : "s"} at ${hex} is ${by} byte${by === 1 ? "" : "s"} ${under ? "before the start of" : "past the end of"} ${where} (${typeName(v.type)}, ${total} bytes, declared at line ${v.line})`,
  };
}

/** The label of the byte at `offset` inside an object: `x`, `a[2]`, `head.next`, `nodes[1].value`. */
function labelAt(name: string, type: Type, offset: number): string {
  if (type.k === "array") {
    const size = sizeOf(type.of), i = Math.floor(offset / size);
    return labelAt(`${name}[${i}]`, type.of, offset - i * size);
  }
  if (type.k === "struct") {
    const f = type.fields.find((m) => offset >= m.offset && offset < m.offset + sizeOf(m.type));
    return f ? labelAt(`${name}.${f.name}`, f.type, offset - f.offset) : `padding in ${name}`;
  }
  return name;
}

/** Name an address in the globals or on the stack. Null when the compiler knows nothing about it (a temporary, say). */
export function describeAddress(info: DebugInfo, frames: readonly Frame[], addr: number): Place | null {
  for (const v of info.globals) {
    if (addr >= v.at && addr < v.at + sizeOf(v.type)) return { label: labelAt(v.name, v.type, addr - v.at), kind: "global", variable: v };
  }
  for (let i = frames.length - 1; i >= 0; i--) {
    const f = frames[i];
    if (addr >= f.fp - 4 && addr < f.fp) return { label: `saved return address of ${f.func}`, kind: "saved", func: f.func };
    if (addr >= f.fp - 8 && addr < f.fp - 4) return { label: `saved frame pointer of ${f.func}`, kind: "saved", func: f.func };
    for (const v of info.funcs.find((x) => x.name === f.func)?.vars ?? []) {
      const start = f.fp + v.at;
      if (addr >= start && addr < start + sizeOf(v.type)) return { label: labelAt(v.name, v.type, addr - start), kind: v.kind, func: f.func, variable: v };
    }
  }
  const s = guardHit(arraySpans(info, frames), addr, 1);
  return s ? { label: `guard space beside ${s.v.name}`, kind: "guard", func: s.func, variable: s.v } : null;
}
