import { INT, array, sizeOf, typeName, type Type } from "./cc/types";
import type { Block, Machine } from "./machine";
import { regionOf } from "./memmap";
import type { DebugInfo } from "./vars";
import { format, hex, read } from "./view";

/**
 * The pointer diagram's data: the live stack frames and globals on the left, the heap blocks on the right, and where every
 * pointer leads. Everything is read from the simulated machine at the current position; nothing is guessed except the type
 * of a heap block, which is the type of the first typed pointer that points at its start (and is said to be so).
 */

/** Where a pointer leads. */
export type Target =
  | { kind: "null" }
  /** A heap block, by its index in the allocation table, and how far into it the pointer points. */
  | { kind: "heap"; block: number; offset: number; freed: boolean }
  /** Another variable (or part of one) on the stack or in the globals. */
  | { kind: "slot"; row: string }
  /** A stack frame's saved registers. */
  | { kind: "frame"; frame: number }
  | { kind: "string"; addr: number; text: string }
  /** The stack below the stack pointer: whatever frame owned it has returned. */
  | { kind: "dead-stack" }
  | { kind: "invalid"; why: string };

export interface Row {
  id: string;
  /** What a click selects: `list`, `list.next`, `heap #3.value`. */
  name: string;
  /** What the row shows: `list`, `.next`, `[2]`. */
  label: string;
  type: Type;
  addr: number;
  size: number;
  depth: number;
  /** A struct or array line that only introduces the rows under it. */
  header: boolean;
  text: string;
  ptr: { value: number; target: Target } | null;
}

export interface Box {
  id: string;
  side: "left" | "right";
  kind: "globals" | "frame" | "heap" | "string";
  title: string;
  note: string;
  rows: Row[];
  addr: number;
  size: number;
  /** For a heap block: its index in the allocation table. */
  block?: number;
  freed?: boolean;
  /** The frame being run. */
  current?: boolean;
  /** A heap block nothing points to. */
  alone?: boolean;
}

export interface Diagram {
  boxes: Box[];
  /** Freed blocks that nothing points to, left out. */
  hiddenFreed: number;
  /** Blocks left out only because there are too many to draw. */
  hiddenBlocks: number;
}

export const MAX_HEAP_BOXES = 24;
export const MAX_ITEMS = 8;

/** True for a target that is drawn in red: a null, dangling or invalid pointer. */
export const isBad = (t: Target): boolean => t.kind === "null" || t.kind === "dead-stack" || t.kind === "invalid" || (t.kind === "heap" && t.freed);

/** The pointer's target in words, for the screen reader list and the tooltips. */
export function describeTarget(t: Target, blocks: readonly Block[]): string {
  switch (t.kind) {
    case "null": return "NULL";
    case "heap": {
      const b = blocks[t.block];
      const at = t.offset ? ` at offset ${t.offset}` : "";
      return `heap block #${t.block + 1}${at}${t.freed ? `, freed${b?.freeLine ? ` at line ${b.freeLine}` : ""}: dangling` : ""}`;
    }
    case "slot": return `the variable ${t.row.replace(/^[fg]\d*:/, "")}`;
    case "frame": return "a saved register of a stack frame";
    case "string": return `the string "${t.text}"`;
    case "dead-stack": return "a stack slot whose frame has returned: dangling";
    case "invalid": return `an invalid address (${t.why})`;
  }
}

/** A pointer's target in a few characters, for the end of its row. */
export function shortTarget(t: Target): string {
  switch (t.kind) {
    case "null": return "NULL";
    case "heap": return `#${t.block + 1}${t.offset ? ` +${t.offset}` : ""}${t.freed ? " freed" : ""}`;
    case "slot": return `→ ${t.row.replace(/^[fg]\d*:/, "")}`;
    case "frame": return "→ frame";
    case "string": return "→ string";
    case "dead-stack": return "dangling";
    case "invalid": return "invalid";
  }
}

/** `s` cut to at most `n` characters, with an ellipsis when something was left out. */
export const fit = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, Math.max(1, n - 1))}…`);


/** The type a heap block is shown as, given a pointer to its start. Null when the pointee says nothing useful. */
export function blockType(size: number, to: Type): Type | null {
  if (to.k === "void") return null;
  if (to.k === "array") return to;
  const each = sizeOf(to);
  if (each <= 0) return null;
  // A block smaller than one struct is still drawn as that struct, with only the fields that fit.
  if (size < each) return to.k === "struct" ? to : null;
  const n = Math.floor(size / each);
  return n > 1 ? array(to, n) : to;
}

export function buildDiagram(m: Machine, debug: DebugInfo | undefined, lineAt: (pc: number) => number | null = () => null): Diagram {
  const blocks = m.allocations();
  const boxes: Box[] = [];

  const rowsOf = (id: string, name: string, label: string, type: Type, addr: number, depth: number): Row[] => {
    const base = { id, name, label, type, addr, size: sizeOf(type), depth };
    if (type.k === "struct" && depth < 2) {
      return [{ ...base, header: true, text: typeName(type), ptr: null }, ...type.fields.flatMap((f) => rowsOf(`${id}.${f.name}`, `${name}.${f.name}`, `.${f.name}`, f.type, addr + f.offset, depth + 1))];
    }
    if (type.k === "array" && depth < 2) {
      const step = sizeOf(type.of), shown = Math.min(type.n, MAX_ITEMS);
      const items = Array.from({ length: shown }, (_, i) => rowsOf(`${id}[${i}]`, `${name}[${i}]`, `[${i}]`, type.of, addr + i * step, depth + 1)).flat();
      const more: Row[] = type.n > shown ? [{ ...base, id: `${id}…`, label: `… ${type.n - shown} more`, size: 0, header: false, text: "", ptr: null }] : [];
      return [{ ...base, header: true, text: typeName(type), ptr: null }, ...items, ...more];
    }
    if (type.k === "ptr") return [{ ...base, header: false, text: "", ptr: { value: read(m, addr, 4), target: { kind: "null" } } }];
    return [{ ...base, header: false, text: format(m, addr, type, 2), ptr: null }];
  };

  // ---- the left side: globals, then frames from main down to the one being run
  const lookup: Row[] = [];
  if (debug?.globals.length) {
    const rows = debug.globals.flatMap((g) => rowsOf(`g:${g.name}`, g.name, g.name, g.type, g.at, 0));
    lookup.push(...rows);
    boxes.push({ id: "globals", side: "left", kind: "globals", title: "Globals", note: "", rows, addr: 0, size: 0 });
  }
  const frames = m.frames();
  frames.forEach((f, i) => {
    const rows = m.variables(i).flatMap((v) => rowsOf(`f${i}:${v.info.name}`, v.info.name, v.info.name, v.info.type, v.addr, 0));
    lookup.push(...rows);
    const last = i === frames.length - 1;
    boxes.push({ id: `frame${i}`, side: "left", kind: "frame", title: `${f.func}()`, note: last ? "running" : `stopped at line ${lineAt(frames[i + 1].callPc) ?? "?"}`, rows, addr: f.fp, size: 0, current: last });
  });

  /** The row a stack or global address belongs to: the largest row that starts there, else the smallest that contains it. */
  const rowAt = (addr: number): Row | null => {
    let start: Row | null = null, inside: Row | null = null;
    for (const r of lookup) {
      if (r.size === 0) continue;
      if (r.addr === addr && (!start || r.size > start.size)) start = r;
      else if (addr > r.addr && addr < r.addr + r.size && (!inside || r.size < inside.size)) inside = r;
    }
    return start ?? inside;
  };

  const strings = new Map<number, string>();
  const stringAt = (addr: number): string => {
    let s = "";
    for (let a = addr; a < m.rodataEnd && m.mem[a] !== 0 && s.length < 24; a++) s += String.fromCharCode(m.mem[a]);
    return s + (addr + s.length < m.rodataEnd && m.mem[addr + s.length] !== 0 ? "…" : "");
  };

  /** What a pointer value points at, in the machine as it is now. */
  const aim = (v: number): Target => {
    if (v === 0) return { kind: "null" };
    const region = regionOf(v, m.codeEnd, m.rodataEnd);
    if (region === "heap") {
      const b = blocks.findIndex((x) => v >= x.addr && v <= x.addr + x.size);
      return b < 0 ? { kind: "invalid", why: "inside no heap block" } : { kind: "heap", block: b, offset: v - blocks[b].addr, freed: blocks[b].state === "freed" };
    }
    if (region === "stack") {
      if (v < m.regs[2] >>> 0) return { kind: "dead-stack" };
      const fi = frames.findIndex((f) => v >= f.fp - 8 && v < f.fp);
      if (fi >= 0) return { kind: "frame", frame: fi };
      const r = rowAt(v);
      return r ? { kind: "slot", row: r.id } : { kind: "invalid", why: "no variable lives there" };
    }
    if (region === "data") {
      const r = rowAt(v);
      return r ? { kind: "slot", row: r.id } : { kind: "invalid", why: "no global lives there" };
    }
    if (region === "rodata") { const text = stringAt(v); strings.set(v, text); return { kind: "string", addr: v, text }; }
    return { kind: "invalid", why: region === "null" ? "inside the null page" : region === "code" ? "inside the code" : region === "guard" ? "in the guard gap" : "unmapped" };
  };

  // ---- heap blocks: typed by the first typed pointer that points at their start, and their own pointers followed in turn
  const typed = new Map<number, Box>();
  const targeted = new Set<number>();
  const heapBox = (i: number, t: Type): Box => {
    const b = blocks[i], name = `heap #${i + 1}`;
    const fits = (r: Row) => r.addr + r.size <= b.addr + b.size;
    const rows = (t.k === "struct" ? t.fields.flatMap((f) => rowsOf(`h${i}.${f.name}`, `${name}.${f.name}`, `.${f.name}`, f.type, b.addr + f.offset, 1))
      : t.k === "array" ? rowsOf(`h${i}`, name, name, t, b.addr, 0).slice(1)
      : rowsOf(`h${i}.value`, name, "value", t, b.addr, 1)).filter(fits);
    return { id: `heap${i}`, side: "right", kind: "heap", title: `${name}`, note: `${typeName(t)}${b.state === "freed" ? " · freed" : ""}`, rows, addr: b.addr, size: b.size, block: i, freed: b.state === "freed" };
  };

  const pending = lookup.filter((r) => r.ptr);
  for (let r = pending.shift(); r; r = pending.shift()) {
    const p = r.ptr!;
    p.target = aim(p.value);
    if (p.target.kind !== "heap") continue;
    targeted.add(p.target.block);
    if (p.target.offset !== 0 || typed.has(p.target.block) || r.type.k !== "ptr") continue;
    const t = blockType(blocks[p.target.block].size, r.type.to);
    if (!t) continue;
    const box = heapBox(p.target.block, t);
    typed.set(p.target.block, box);
    pending.push(...box.rows.filter((x) => x.ptr));
  }

  let hiddenFreed = 0, hiddenBlocks = 0;
  const heap: Box[] = [];
  blocks.forEach((b, i) => {
    const box = typed.get(i);
    if (box) { heap.push({ ...box, alone: false }); return; }
    if (b.state === "freed" && !targeted.has(i)) { hiddenFreed++; return; }
    const words = b.size >= 4, n = Math.min(MAX_ITEMS, words ? Math.floor(b.size / 4) : b.size);
    const rows: Row[] = Array.from({ length: n }, (_, k) => {
      const at = b.addr + k * (words ? 4 : 1);
      return { id: `h${i}+${k}`, name: `heap #${i + 1}+${k * (words ? 4 : 1)}`, label: `+${k * (words ? 4 : 1)}`, type: INT, addr: at, size: words ? 4 : 1, depth: 1, header: false, text: hex(read(m, at, words ? 4 : 1)).replace(/^0x0*(?=[0-9a-f])/, "0x"), ptr: null };
    });
    heap.push({ id: `heap${i}`, side: "right", kind: "heap", title: `heap #${i + 1}`, note: `${b.size} B, ${!targeted.has(i) ? "no pointer" : "untyped"}${b.state === "freed" ? " · freed" : ""}`, rows, addr: b.addr, size: b.size, block: i, freed: b.state === "freed", alone: !targeted.has(i) });
  });
  if (heap.length > MAX_HEAP_BOXES) { hiddenBlocks = heap.length - MAX_HEAP_BOXES; heap.length = MAX_HEAP_BOXES; }
  boxes.push(...heap);
  for (const [addr, text] of strings) boxes.push({ id: `str${addr}`, side: "right", kind: "string", title: "String", note: "read-only", rows: [{ id: `s${addr}`, name: hex(addr), label: `"${text}"`, type: INT, addr, size: 0, depth: 1, header: false, text: "", ptr: null }], addr, size: 0 });
  return { boxes, hiddenFreed, hiddenBlocks };
}

// ---- layout

export const ROW = 22;
export const HEAD = 28;
export const GAP = 12;
export const BOX_W = 200;
export const LEFT_X = 8;
export const RIGHT_X = LEFT_X + BOX_W + 120;
/** Room to the right of the heap column for arrows that go from a block to another block. */
export const LOOP = 56;
export const WIDTH = RIGHT_X + BOX_W + LOOP;

export interface PlacedRow extends Row { x: number; y: number; w: number }
export interface PlacedBox extends Omit<Box, "rows"> { x: number; y: number; w: number; h: number; rows: PlacedRow[] }

export interface Path {
  id: string;
  from: string;
  d: string;
  bad: boolean;
  /** An arrow that starts in freed memory. */
  faded: boolean;
  /** Ends in a bar instead of an arrow: it leads nowhere. */
  stop?: boolean;
  label: { x: number; y: number; text: string; anchor: "start" | "end" } | null;
  /** The arrow in words, for the screen reader list and the tooltip. */
  sentence: string;
}

export interface Layout { width: number; height: number; boxes: PlacedBox[]; paths: Path[] }

export function layoutDiagram(d: Diagram, blocks: readonly Block[] = []): Layout {
  const placed: PlacedBox[] = [];
  const y = { left: GAP, right: GAP };
  for (const b of d.boxes) {
    const x = b.side === "left" ? LEFT_X : RIGHT_X, top = y[b.side];
    const rows = b.rows.map((r, i) => ({ ...r, x, y: top + HEAD + i * ROW, w: BOX_W }));
    const h = HEAD + Math.max(1, rows.length) * ROW + 6;
    placed.push({ ...b, rows, x, y: top, w: BOX_W, h });
    y[b.side] = top + h + GAP;
  }
  const height = Math.max(y.left, y.right) + 4;

  const rowCenter = (r: PlacedRow) => r.y + ROW / 2;
  const boxOf = (pred: (b: PlacedBox) => boolean) => placed.find(pred);
  const rowIn = (id: string): { box: PlacedBox; row: PlacedRow } | null => {
    for (const box of placed) { const row = box.rows.find((r) => r.id === id); if (row) return { box, row }; }
    return null;
  };

  const paths: Path[] = [];
  for (const box of placed) {
    for (const r of box.rows) {
      if (!r.ptr) continue;
      const t = r.ptr.target, bad = isBad(t), id = `p:${r.id}`;
      const faded = !!box.freed;
      const sentence = `${r.name} points to ${describeTarget(t, blocks)}`;
      const sy = rowCenter(r);
      const sx = box.x + box.w;
      // A pointer that leads nowhere ends in a short bar, not an arrow. Its row already says NULL, dangling or invalid.
      const stub = (text: string | null): Path => ({ id, from: r.id, d: `M ${sx} ${sy} H ${sx + 22} M ${sx + 22} ${sy - 6} V ${sy + 6}`, bad: true, faded, stop: true, label: text ? { x: sx + 28, y: sy + 4, text, anchor: "start" } : null, sentence });
      if (t.kind === "null" || t.kind === "dead-stack" || t.kind === "invalid") { paths.push(stub(null)); continue; }
      let end: { x: number; y: number; side: "left" | "right" } | null = null;
      let label: Path["label"] = null;
      if (t.kind === "heap") {
        const tb = boxOf((b) => b.block === t.block);
        if (!tb) { paths.push(stub(`#${t.block + 1}: not drawn`)); continue; }
        const row = tb.rows.find((x) => !x.header && x.size > 0 && x.addr === (blocks[t.block]?.addr ?? 0) + t.offset);
        end = { x: tb.x, y: row ? rowCenter(row) : tb.y + HEAD / 2, side: "left" };
        if (box.side === "right") end = { x: tb.x + tb.w, y: end.y, side: "right" };
        if (t.offset) label = { x: end.x + (end.side === "left" ? -6 : 6), y: end.y - 4, text: `+${t.offset}`, anchor: end.side === "left" ? "end" : "start" };
      } else if (t.kind === "slot") {
        const hit = rowIn(t.row);
        if (!hit) { paths.push(stub("?")); continue; }
        end = { x: hit.box.x + hit.box.w, y: rowCenter(hit.row), side: "right" };
      } else if (t.kind === "frame") {
        const tb = boxOf((b) => b.id === `frame${t.frame}`);
        if (!tb) { paths.push(stub("?")); continue; }
        end = { x: tb.x + tb.w, y: tb.y + HEAD / 2, side: "right" };
      } else {
        const tb = boxOf((b) => b.id === `str${t.addr}`);
        if (!tb) { paths.push(stub("?")); continue; }
        end = box.side === "right" ? { x: tb.x + tb.w, y: tb.y + HEAD + ROW / 2, side: "right" } : { x: tb.x, y: tb.y + HEAD + ROW / 2, side: "left" };
      }
      // An arrow from a right-hand box to a left-hand one leaves from the box's left edge so it does not cross its own box.
      const fromLeftEdge = box.side === "right" && end.x < RIGHT_X && end.side === "right";
      const x0 = fromLeftEdge ? box.x : sx;
      let d: string;
      if (end.side === "left") {
        d = `M ${x0} ${sy} C ${x0 + 56} ${sy}, ${end.x - 56} ${end.y}, ${end.x} ${end.y}`;
      } else if (fromLeftEdge) {
        d = `M ${x0} ${sy} C ${x0 - 60} ${sy}, ${end.x + 60} ${end.y}, ${end.x} ${end.y}`;
      } else {
        const bulge = 18 + Math.min(34, Math.abs(end.y - sy) / 4);
        d = `M ${x0} ${sy} C ${x0 + bulge} ${sy}, ${end.x + bulge} ${end.y}, ${end.x} ${end.y}`;
      }
      paths.push({ id, from: r.id, d, bad, faded, label, sentence });
    }
  }
  return { width: WIDTH, height, boxes: placed, paths };
}
