/** Board design: parts on a canvas and the wires between their pins. JSON-serialisable. */

export const KINDS = ["IN", "OUT", "NOT", "AND", "OR", "NAND", "NOR", "XOR", "XNOR", "MUX2", "MUX4", "DEC24", "DEC38"] as const;
export type Kind = (typeof KINDS)[number];

export interface Part { id: number; kind: Kind; x: number; y: number; on?: boolean }
/** From output pin `out` of part `a`, to input pin `pin` of part `b`. */
export interface Wire { a: number; out: number; b: number; pin: number }
export interface Board { parts: Part[]; wires: Wire[]; goal: string; trace?: boolean }

/** Largest board a saved design may use. What is on screen is the canvas, which grows to fill the space (see BuilderCanvas). */
export const BOARD_W = 2000;
export const BOARD_H = 1200;
export const MAX_PARTS = 40;
export const MAX_SWITCHES = 6;
export const EMPTY: Board = { parts: [], wires: [], goal: "free" };

export interface Pin { x: number; y: number; label: string; bottom?: boolean }
export interface Shape { name: string; w: number; h: number; inputs: Pin[]; outputs: Pin[] }

const left = (h: number, labels: string[]): Pin[] => labels.map((label, i) => ({ x: 0, y: (h * (i + 1)) / (labels.length + 1), label }));
const gate = (name: string, pins: number): Shape => ({ name, w: 70, h: 40, inputs: left(40, Array(pins).fill("")), outputs: [{ x: 70, y: 20, label: "" }] });
const mux = (name: string, data: string[], sel: string[]): Shape => {
  const h = data.length * 28 + 16;
  const bottom = sel.map((label, i) => ({ x: (60 * (i + 1)) / (sel.length + 1), y: h, label, bottom: true }));
  return { name, w: 60, h, inputs: [...left(h, data), ...bottom], outputs: [{ x: 60, y: h / 2, label: "Y" }] };
};
const decoder = (name: string, sel: string[]): Shape => {
  const n = 1 << sel.length;
  const h = n * 20 + 20;
  return { name, w: 80, h, inputs: left(h, sel), outputs: Array.from({ length: n }, (_, i) => ({ x: 80, y: 20 + i * 20, label: `D${i}` })) };
};

export const SHAPES: Record<Kind, Shape> = {
  IN: { name: "Switch", w: 40, h: 40, inputs: [], outputs: [{ x: 40, y: 20, label: "" }] },
  OUT: { name: "Lamp", w: 40, h: 40, inputs: left(40, [""]), outputs: [] },
  NOT: gate("NOT", 1), AND: gate("AND", 2), OR: gate("OR", 2), NAND: gate("NAND", 2),
  NOR: gate("NOR", 2), XOR: gate("XOR", 2), XNOR: gate("XNOR", 2),
  MUX2: mux("2:1 MUX", ["D0", "D1"], ["S"]),
  MUX4: mux("4:1 MUX", ["D0", "D1", "D2", "D3"], ["S1", "S0"]),
  DEC24: decoder("2→4 decoder", ["A1", "A0"]),
  DEC38: decoder("3→8 decoder", ["A2", "A1", "A0"]),
};

const snap = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v / 10) * 10));

/** Switches are A, B, C… and lamps Y1, Y2…, in the order they were placed. */
export function partName(board: Board, p: Part): string {
  const i = board.parts.filter((q) => q.kind === p.kind).findIndex((q) => q.id === p.id);
  if (p.kind === "IN") return String.fromCharCode(65 + i);
  return p.kind === "OUT" ? `Y${i + 1}` : `${SHAPES[p.kind].name} #${i + 1}`;
}

export function addPart(b: Board, kind: Kind, x: number, y: number): Board {
  if (b.parts.length >= MAX_PARTS || (kind === "IN" && b.parts.filter((p) => p.kind === "IN").length >= MAX_SWITCHES)) return b;
  const id = 1 + Math.max(0, ...b.parts.map((p) => p.id));
  const s = SHAPES[kind];
  return { ...b, parts: [...b.parts, { id, kind, x: snap(x, BOARD_W - s.w), y: snap(y, BOARD_H - s.h - 16) }] };
}

export function movePart(b: Board, id: number, x: number, y: number): Board {
  return { ...b, parts: b.parts.map((p) => (p.id === id ? { ...p, x: snap(x, BOARD_W - SHAPES[p.kind].w), y: snap(y, BOARD_H - SHAPES[p.kind].h - 16) } : p)) };
}

export const toggle = (b: Board, id: number): Board => ({ ...b, parts: b.parts.map((p) => (p.id === id && p.kind === "IN" ? { ...p, on: !p.on } : p)) });

const pinout = (k: Kind) => JSON.stringify([SHAPES[k].inputs.map((p) => p.label), SHAPES[k].outputs.map((p) => p.label)]);

/** Parts that fit the same wires: same input pins and same output pins. */
export const replacements = (kind: Kind): Kind[] => KINDS.filter((k) => k !== kind && pinout(k) === pinout(kind));

/** Swaps a part in place and keeps its wires. A part that does not fit is refused. */
export function replacePart(b: Board, id: number, kind: Kind): Board {
  return { ...b, parts: b.parts.map((p) => (p.id === id && replacements(p.kind).includes(kind) ? { ...p, kind } : p)) };
}

export const removePart = (b: Board, id: number): Board => ({ ...b, parts: b.parts.filter((p) => p.id !== id), wires: b.wires.filter((w) => w.a !== id && w.b !== id) });

/** An input pin holds one wire, so a new wire replaces the old one. */
export function connect(b: Board, w: Wire): Board {
  const from = b.parts.find((p) => p.id === w.a);
  const to = b.parts.find((p) => p.id === w.b);
  if (!from || !to || !SHAPES[from.kind].outputs[w.out] || !SHAPES[to.kind].inputs[w.pin]) return b;
  return { ...b, wires: [...b.wires.filter((q) => q.b !== w.b || q.pin !== w.pin), w] };
}

export const disconnect = (b: Board, to: number, pin: number): Board => ({ ...b, wires: b.wires.filter((w) => w.b !== to || w.pin !== pin) });

/** Rebuilds a saved board through the editing functions, so bad data cannot get in. */
export function normalise(raw: unknown): Board {
  const r = (raw ?? {}) as Partial<Board>;
  let b: Board = { ...EMPTY, goal: typeof r.goal === "string" ? r.goal : "free", ...(r.trace ? { trace: true } : {}) };
  for (const p of Array.isArray(r.parts) ? r.parts : []) {
    if (!p || !KINDS.includes(p.kind) || !Number.isInteger(p.id) || b.parts.some((q) => q.id === p.id)) continue;
    const next = addPart(b, p.kind, Number(p.x) || 0, Number(p.y) || 0);
    if (next === b) continue;
    b = { ...next, parts: [...b.parts, { ...next.parts[next.parts.length - 1]!, id: p.id, ...(p.on ? { on: true } : {}) }] };
  }
  for (const w of Array.isArray(r.wires) ? r.wires : []) if (w) b = connect(b, w);
  return b;
}
