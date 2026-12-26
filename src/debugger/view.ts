import { sizeOf, type Type } from "./cc/types";
import type { Machine } from "./machine";
import { regionOf } from "./memmap";

export const hex = (n: number) => "0x" + (n >>> 0).toString(16).padStart(8, "0");

export const read = (m: Machine, addr: number, size: number): number => {
  let v = 0;
  for (let i = 0; i < size; i++) v += m.mem[addr + i] * 256 ** i;
  return v;
};

/** What a pointer points at, in the program's own terms. */
export function target(m: Machine, p: number): string {
  if (p === 0) return "NULL";
  if (regionOf(p, m.codeEnd, m.rodataEnd) === "heap") {
    const blocks = m.allocations(), i = blocks.findIndex((b) => p >= b.addr && p <= b.addr + b.size);
    if (i < 0) return `${hex(p)} (not allocated)`;
    const b = blocks[i], off = p - b.addr;
    return `→ heap #${i + 1}${off ? ` +${off}` : ""}${b.state === "freed" ? " (freed: dangling)" : ""}`;
  }
  const place = m.describe(p);
  return place ? `→ ${place.label}` : hex(p);
}

/** The value of an object in memory, written the way C would show it. */
export function format(m: Machine, addr: number, t: Type, depth = 0): string {
  if (t.k === "array") {
    if (depth > 1) return "{…}";
    const step = sizeOf(t.of), shown = Math.min(t.n, 8);
    const items = Array.from({ length: shown }, (_, i) => format(m, addr + i * step, t.of, depth + 1));
    return `{${items.join(", ")}${t.n > shown ? ", …" : ""}}`;
  }
  if (t.k === "struct") {
    if (depth > 1) return "{…}";
    return `{${t.fields.map((f) => `${f.name}: ${format(m, addr + f.offset, f.type, depth + 1)}`).join(", ")}}`;
  }
  const size = sizeOf(t), raw = read(m, addr, size);
  if (t.k === "ptr") return target(m, raw);
  if (t.k === "char" && t.bool) return raw === 0 ? "false" : raw === 1 ? "true" : `${raw} (not a bool value)`;
  const signed = !("unsigned" in t && t.unsigned) && raw >= 2 ** (size * 8 - 1) ? raw - 2 ** (size * 8) : raw;
  return t.k === "char" && raw >= 32 && raw < 127 ? `${signed} '${String.fromCharCode(raw)}'` : String(signed);
}

/** Registers and bytes written by records [from, to). */
export function changes(records: readonly { reg: { reg: number } | null; mem: { addr: number; size: number } | null; bulk: { addr: number; after: number[] } | null }[], [from, to]: [number, number]) {
  const regs = new Set<number>(), bytes = new Set<number>();
  for (const r of records.slice(from, to)) {
    if (r.reg) regs.add(r.reg.reg);
    if (r.mem) for (let i = 0; i < r.mem.size; i++) bytes.add(r.mem.addr + i);
    if (r.bulk) r.bulk.after.forEach((_, i) => bytes.add(r.bulk!.addr + i));
  }
  return { regs, bytes, touched: (addr: number, size: number) => { for (let i = 0; i < size; i++) if (bytes.has(addr + i)) return true; return false; } };
}
