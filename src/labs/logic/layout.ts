import type { Gate, Netlist } from "./netlist";
import { levels } from "./netlist";

/** Geometry for drawing a netlist. Pure data, no React. Columns are logic depth: inputs, gates by level, outputs. */

export const COL_PITCH = 150;
export const NODE_W = 60;
export const MARGIN_X = 16;
export const MARGIN_TOP = 34;
export const NODE_GAP = 26;

export type NodeKind = "input" | "gate" | "dummy" | "output" | "macro";

/** A block drawn as one box (for example a master-slave flip-flop). Its gates are still simulated individually. */
export interface MacroInfo {
  title: string;
  inPins: { net: string; label: string }[];
  outPins: { net: string; label: string }[];
  /** Every net driven inside the block. The box flashes when any of them changes. */
  members: string[];
}

export interface LayoutNode {
  id: string;
  kind: NodeKind;
  col: number;
  net: string;
  gate?: Gate;
  macro?: MacroInfo;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Number of input pins (gates only). */
  pins: number;
}

export interface LayoutWire {
  id: string;
  net: string;
  srcCol: number;
  points: [number, number][];
}

export interface Junction {
  x: number;
  y: number;
  net: string;
}

export interface Layout {
  nodes: LayoutNode[];
  wires: LayoutWire[];
  junctions: Junction[];
  width: number;
  height: number;
}

export function gateHeight(inputs: number): number {
  return inputs <= 1 ? 40 : inputs === 2 ? 44 : inputs === 3 ? 56 : 68;
}

export function colX(col: number): number {
  return MARGIN_X + col * COL_PITCH;
}

/** y of an input pin of a node (gates) or of its single connection point (everything else). */
export function pinY(n: LayoutNode, pin = 0): number {
  return n.kind === "gate" || n.kind === "macro" ? n.y + (n.h * (pin + 1)) / (n.pins + 1) : n.y + n.h / 2;
}

/** y of an output pin. Only macros have more than one. */
export function outPinY(n: LayoutNode, pin = 0): number {
  return n.kind === "macro" && n.macro ? n.y + (n.h * (pin + 1)) / (n.macro.outPins.length + 1) : n.y + n.h / 2;
}

interface Edge {
  net: string;
  from: string;
  to: string;
  pin: number;
}

export function layoutNetlist(nl: Netlist): Layout {
  const lv = levels(nl);
  const maxLevel = Math.max(1, ...nl.gates.map((g) => lv[g.out] ?? 1));
  const outCol = maxLevel + 1;

  const driverCol: Record<string, number> = {};
  for (const i of nl.inputs) driverCol[i] = 0;
  for (const g of nl.gates) driverCol[g.out] = lv[g.out] ?? 1;
  const isInput = new Set(nl.inputs);

  const lastCol: Record<string, number> = {};
  const note = (net: string, col: number) => {
    lastCol[net] = Math.max(lastCol[net] ?? 0, col);
  };
  for (const g of nl.gates) for (const n of g.in) note(n, lv[g.out] ?? 1);
  for (const o of nl.outputs) note(o, outCol);

  const nodes = new Map<string, LayoutNode>();
  const add = (n: Omit<LayoutNode, "x" | "y">) => nodes.set(n.id, { ...n, x: 0, y: 0 });
  for (const i of nl.inputs) add({ id: `in:${i}`, kind: "input", col: 0, net: i, w: 54, h: 30, pins: 0 });
  for (const g of nl.gates) add({ id: `g:${g.out}`, kind: "gate", col: lv[g.out] ?? 1, net: g.out, gate: g, w: NODE_W, h: gateHeight(g.in.length), pins: g.in.length });
  for (const o of nl.outputs) add({ id: `out:${o}`, kind: "output", col: outCol, net: o, w: NODE_W, h: 30, pins: 1 });

  const driverId = (net: string) => (isInput.has(net) ? `in:${net}` : `g:${net}`);
  const elementAt = (net: string, col: number) => (col === driverCol[net] ? driverId(net) : `d:${net}:${col}`);

  // Nets that skip columns get a pass-through node in every column they cross, so the wire routes between gates.
  for (const net of Object.keys(lastCol)) {
    const d = driverCol[net] ?? 0;
    for (let k = d + 1; k < (lastCol[net] ?? 0); k++) add({ id: `d:${net}:${k}`, kind: "dummy", col: k, net, w: NODE_W, h: 8, pins: 1 });
  }

  const edges: Edge[] = [];
  for (const g of nl.gates) g.in.forEach((n, pin) => edges.push({ net: n, from: elementAt(n, (lv[g.out] ?? 1) - 1), to: `g:${g.out}`, pin }));
  for (const o of nl.outputs) edges.push({ net: o, from: elementAt(o, outCol - 1), to: `out:${o}`, pin: 0 });
  for (const n of nodes.values()) if (n.kind === "dummy") edges.push({ net: n.net, from: elementAt(n.net, n.col - 1), to: n.id, pin: 0 });

  const columns: LayoutNode[][] = Array.from({ length: outCol + 1 }, () => []);
  for (const n of nodes.values()) columns[n.col]?.push(n);

  const total = (col: LayoutNode[]) => col.reduce((s, n) => s + n.h, 0) + NODE_GAP * Math.max(0, col.length - 1);
  const tallest = Math.max(...columns.map(total));
  const stack = (col: LayoutNode[]) => {
    let y = MARGIN_TOP + (tallest - total(col)) / 2;
    for (const n of col) {
      n.y = y;
      y += n.h + NODE_GAP;
    }
  };
  const place = () => {
    columns.forEach((col, c) => {
      stack(col);
      for (const n of col) n.x = n.kind === "input" ? colX(c) + NODE_W - n.w : colX(c);
    });
  };
  place();

  const centre = (n: LayoutNode) => n.y + n.h / 2;
  const reorder = (c: number, side: "from" | "to") => {
    const col = columns[c];
    if (!col) return;
    const key = new Map<string, number>();
    for (const n of col) {
      const ys = edges
        .filter((e) => (side === "from" ? e.to === n.id : e.from === n.id))
        .map((e) => nodes.get(side === "from" ? e.from : e.to))
        .filter((x): x is LayoutNode => !!x)
        .map(centre);
      key.set(n.id, ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : centre(n));
    }
    col.sort((a, b) => (key.get(a.id) ?? 0) - (key.get(b.id) ?? 0));
    stack(col);
  };
  // Inputs and outputs keep their declared order. Everything between is ordered to shorten wires.
  for (let pass = 0; pass < 4; pass++) {
    if (pass % 2 === 0) for (let c = 1; c < outCol; c++) reorder(c, "from");
    else for (let c = outCol - 1; c >= 1; c--) reorder(c, "to");
  }

  // One vertical trunk per net in each gap, so different nets never share a vertical run.
  const wires: LayoutWire[] = [];
  const junctions: Junction[] = [];
  const get = (id: string) => nodes.get(id) as LayoutNode;
  for (let g = 1; g <= outCol; g++) {
    const here = edges.filter((e) => get(e.to).col === g);
    const nets = [...new Set(here.map((e) => e.net))].sort((a, b) => {
      const ya = centre(get(here.find((e) => e.net === a)!.from));
      const yb = centre(get(here.find((e) => e.net === b)!.from));
      return ya - yb || a.localeCompare(b);
    });
    const gapStart = colX(g - 1) + NODE_W;
    const usable = COL_PITCH - NODE_W - 28;
    const trunk = (net: string) => gapStart + 14 + ((nets.indexOf(net) + 1) * usable) / (nets.length + 1);
    const bySource = new Map<string, Edge[]>();
    for (const e of here) {
      const from = get(e.from);
      const to = get(e.to);
      const sx = from.x + from.w;
      const sy = centre(from);
      const dx = to.x;
      const dy = pinY(to, e.pin);
      const xm = trunk(e.net);
      const pts: [number, number][] = sy === dy ? [[sx, sy], [dx, dy]] : [[sx, sy], [xm, sy], [xm, dy], [dx, dy]];
      wires.push({ id: `${e.net}:${e.from}>${e.to}:${e.pin}`, net: e.net, srcCol: from.col, points: pts });
      bySource.set(e.from, [...(bySource.get(e.from) ?? []), e]);
    }
    for (const [src, list] of bySource) {
      const from = get(src);
      const sy = centre(from);
      const bends = list.some((e) => pinY(get(e.to), e.pin) !== sy);
      if (list.length > 1 && bends) junctions.push({ x: trunk(from.net), y: sy, net: from.net });
    }
  }
  for (const n of nodes.values()) {
    if (n.kind === "dummy") wires.push({ id: `thru:${n.id}`, net: n.net, srcCol: n.col, points: [[n.x, centre(n)], [n.x + n.w, centre(n)]] });
  }

  return {
    nodes: [...nodes.values()].filter((n) => n.kind !== "dummy"),
    wires,
    junctions,
    width: colX(outCol) + NODE_W + 50,
    height: MARGIN_TOP + tallest + 30,
  };
}
