import { sizeOf, type Type } from "./cc/types";
import type { Machine, StepRecord } from "./machine";
import { regionOf } from "./memmap";
import { read } from "./view";

/** One object the learner is following across the panels. */
export interface Selection {
  name: string;
  addr: number;
  size: number;
  type?: Type;
  /** The step that created the storage. A different value later means this storage is gone or reused. */
  born: number;
}

export const regionAt = (m: Machine, addr: number) => regionOf(addr, m.codeEnd, m.rodataEnd);

/**
 * The step that brought the storage at `addr` into being: the call for a stack slot, the malloc for a heap block,
 * 0 for static data. -1 when no live frame or block owns the address.
 */
export function bornAt(m: Machine, records: readonly StepRecord[], position: number, addr: number): number {
  const region = regionAt(m, addr);
  if (region === "heap") {
    const b = m.allocations().find((x) => addr >= x.addr && addr < x.addr + Math.max(1, x.cap));
    return b ? b.allocStep : -1;
  }
  if (region !== "stack") return 0;
  const frames = m.frames();
  const owner = frames.find((f, i) => addr < f.fp && (i === frames.length - 1 || addr >= frames[i + 1].fp));
  if (!owner || addr < m.regs[2] >>> 0) return -1;
  for (let i = position - 1; i >= 0; i--) {
    const f = records[i].frame;
    if (f?.kind === "push" && f.frame.fp === owner.fp) return i;
  }
  return -1;
}

export function select(m: Machine, records: readonly StepRecord[], position: number, name: string, addr: number, type?: Type, size = type ? sizeOf(type) : 4): Selection {
  return { name, addr, type, size, born: bornAt(m, records, position, addr) };
}

export const alive = (m: Machine, records: readonly StepRecord[], position: number, s: Selection): boolean =>
  s.born >= 0 && bornAt(m, records, position, s.addr) === s.born;

/** Index of the last step before `position` that wrote any byte of the object, not looking back past `since`. */
export function lastWrite(records: readonly StepRecord[], position: number, addr: number, size: number, since = 0): number | null {
  const hit = (a: number, n: number) => a < addr + size && a + n > addr;
  for (let i = position - 1; i >= Math.max(0, since); i--) {
    const r = records[i];
    if ((r.mem && hit(r.mem.addr, r.mem.size)) || (r.bulk && hit(r.bulk.addr, r.bulk.after.length))) return i;
  }
  return null;
}

/** The pointers inside an object that can be followed. NULL and unmapped targets are left out. */
export function links(m: Machine, s: Selection): { from: string; name: string; addr: number; type?: Type }[] {
  const pointers = s.type?.k === "ptr" ? [{ from: s.name, at: s.addr, to: s.type.to }]
    : s.type?.k === "struct" ? s.type.fields.flatMap((f) => (f.type.k === "ptr" ? [{ from: `${s.name}.${f.name}`, at: s.addr + f.offset, to: f.type.to }] : []))
    : [];
  return pointers.flatMap(({ from, at, to }) => {
    const addr = read(m, at, 4), size = to.k === "void" ? 1 : sizeOf(to);
    const region = regionAt(m, addr);
    if (region === "null" || region === "unmapped" || region === "guard" || addr + size > m.mem.length) return [];
    return [{ from, name: `*${from}`, addr, type: to.k === "void" ? undefined : to }];
  });
}
