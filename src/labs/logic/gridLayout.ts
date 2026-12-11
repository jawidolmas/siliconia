import type { Junction, Layout, LayoutNode, LayoutWire, MacroInfo } from "./layout";
import { MARGIN_TOP, MARGIN_X, NODE_W, gateHeight, outPinY, pinY } from "./layout";
import type { Netlist } from "./netlist";

/**
 * Layout for circuits with feedback (latches, flip-flops). Positions are chosen by hand on a grid,
 * but every wire is routed automatically from the netlist, so the picture can never disagree with the simulation.
 */

export const SEQ_COL_PITCH = 168;
export const ROW_H = 96;

export interface MacroSpec extends MacroInfo {
  id: string;
  /** Output nets of every gate inside the block. */
  gates: string[];
  w?: number;
  h?: number;
}

export interface GridSpec {
  /** [column, row] for each input name, gate output net, macro id, and "out:<name>" for output lamps. Rows may be fractional. */
  pos: Record<string, [number, number]>;
  macros?: MacroSpec[];
  /** Nets that must travel along the top or bottom edge instead of straight across the gates. */
  channels?: Record<string, "top" | "bottom">;
}

interface Edge {
  net: string;
  from: LayoutNode;
  fromPin: number;
  to: LayoutNode;
  toPin: number;
}

type Dir = "L" | "R" | "U" | "D";
const OPP: Record<Dir, Dir> = { L: "R", R: "L", U: "D", D: "U" };

function dirOf(a: [number, number], b: [number, number]): Dir {
  return a[0] === b[0] ? (b[1] > a[1] ? "D" : "U") : b[0] > a[0] ? "R" : "L";
}

/** Dots where three or more wire directions of one net meet. */
function junctionsOf(net: string, lines: [number, number][][]): Junction[] {
  const segs: [[number, number], [number, number]][] = [];
  for (const l of lines) for (let i = 1; i < l.length; i++) segs.push([l[i - 1] as [number, number], l[i] as [number, number]]);
  const pts = new Map<string, [number, number]>();
  for (const [a, b] of segs) {
    pts.set(a.join(), a);
    pts.set(b.join(), b);
  }
  const out: Junction[] = [];
  for (const p of pts.values()) {
    const dirs = new Set<Dir>();
    for (const [a, b] of segs) {
      if (a[0] === b[0] && a[1] === b[1]) continue;
      const d = dirOf(a, b);
      if (p[0] === a[0] && p[1] === a[1]) dirs.add(d);
      else if (p[0] === b[0] && p[1] === b[1]) dirs.add(OPP[d]);
      else if (a[0] === b[0] && p[0] === a[0] && p[1] > Math.min(a[1], b[1]) && p[1] < Math.max(a[1], b[1])) (dirs.add("U"), dirs.add("D"));
      else if (a[1] === b[1] && p[1] === a[1] && p[0] > Math.min(a[0], b[0]) && p[0] < Math.max(a[0], b[0])) (dirs.add("L"), dirs.add("R"));
    }
    if (dirs.size >= 3) out.push({ x: p[0], y: p[1], net });
  }
  return out;
}

export function layoutGrid(nl: Netlist, spec: GridSpec): Layout {
  const macros = spec.macros ?? [];
  const inMacro = new Map<string, MacroSpec>();
  for (const m of macros) for (const g of m.gates) inMacro.set(g, m);

  const nodes = new Map<string, LayoutNode>();
  const place = (key: string, n: Omit<LayoutNode, "x" | "y" | "col">) => {
    const p = spec.pos[key];
    if (!p) throw new Error(`no grid position for ${key}`);
    const centre = MARGIN_TOP + 28 + p[1] * ROW_H;
    const left = MARGIN_X + p[0] * SEQ_COL_PITCH;
    nodes.set(n.id, { ...n, col: p[0], x: n.kind === "input" ? left + NODE_W - n.w : left, y: centre - n.h / 2 });
  };
  for (const i of nl.inputs) place(i, { id: `in:${i}`, kind: "input", net: i, w: 54, h: 30, pins: 0 });
  for (const g of nl.gates) if (!inMacro.has(g.out)) place(g.out, { id: `g:${g.out}`, kind: "gate", net: g.out, gate: g, w: NODE_W, h: gateHeight(g.in.length), pins: g.in.length });
  for (const m of macros) {
    const pins = Math.max(m.inPins.length, m.outPins.length);
    place(m.id, { id: `m:${m.id}`, kind: "macro", net: m.id, macro: m, w: m.w ?? 100, h: m.h ?? 40 + pins * 36, pins: m.inPins.length });
  }
  for (const o of nl.outputs) place(`out:${o}`, { id: `out:${o}`, kind: "output", net: o, w: NODE_W, h: 30, pins: 1 });

  // Who drives each net, and on which output pin.
  const driver = (net: string): { node: LayoutNode; pin: number } => {
    const m = macros.find((mm) => mm.outPins.some((p) => p.net === net));
    if (m) return { node: nodes.get(`m:${m.id}`) as LayoutNode, pin: m.outPins.findIndex((p) => p.net === net) };
    const id = nl.inputs.includes(net) ? `in:${net}` : `g:${net}`;
    return { node: nodes.get(id) as LayoutNode, pin: 0 };
  };

  const edges: Edge[] = [];
  for (const g of nl.gates) {
    if (inMacro.has(g.out)) continue;
    g.in.forEach((n, pin) => {
      const d = driver(n);
      edges.push({ net: n, from: d.node, fromPin: d.pin, to: nodes.get(`g:${g.out}`) as LayoutNode, toPin: pin });
    });
  }
  for (const m of macros) {
    m.inPins.forEach((p, pin) => {
      const d = driver(p.net);
      edges.push({ net: p.net, from: d.node, fromPin: d.pin, to: nodes.get(`m:${m.id}`) as LayoutNode, toPin: pin });
    });
  }
  for (const o of nl.outputs) {
    const d = driver(o);
    edges.push({ net: o, from: d.node, fromPin: d.pin, to: nodes.get(`out:${o}`) as LayoutNode, toPin: 0 });
  }

  const all = [...nodes.values()];
  const cols = Math.max(...all.map((n) => n.col)) + 1;
  const right = (c: number) => Math.max(...all.filter((n) => n.col === c).map((n) => n.x + n.w), MARGIN_X);
  const left = (c: number) => Math.min(...all.filter((n) => n.col === c).map((n) => n.x), Infinity);
  const topY = MARGIN_TOP - 18;
  const bottomY = Math.max(...all.map((n) => n.y + n.h)) + 18;

  const lanes = new Map<string, number>();
  const laneCount = new Map<number, number>();
  /** One vertical lane per (gap, key). Same key reuses the lane, so a net fans out along one trunk. */
  const lane = (gap: number, key: string): number => {
    const k = `${gap}|${key}`;
    let idx = lanes.get(k);
    if (idx === undefined) {
      idx = laneCount.get(gap) ?? 0;
      laneCount.set(gap, idx + 1);
      lanes.set(k, idx);
    }
    const start = right(gap - 1);
    const end = left(gap);
    const room = Math.max(12, end - start - 24);
    return start + 12 + Math.min(idx * 6, room);
  };
  const chanIdx = new Map<string, number>();
  const chan = (key: string) => {
    let i = chanIdx.get(key);
    if (i === undefined) {
      i = [...chanIdx.keys()].filter((k) => k.split("|")[0] === key.split("|")[0]).length;
      chanIdx.set(key, i);
    }
    return i;
  };

  const wires: LayoutWire[] = [];
  const byNet = new Map<string, [number, number][][]>();
  const push = (e: Edge, pts: [number, number][]) => {
    wires.push({ id: `${e.net}:${e.from.id}>${e.to.id}:${e.toPin}`, net: e.net, srcCol: e.from.col, points: pts });
    byNet.set(e.net, [...(byNet.get(e.net) ?? []), pts]);
  };

  for (const e of edges) {
    const sx = e.from.x + e.from.w;
    const sy = outPinY(e.from, e.fromPin);
    const tx = e.to.x;
    const ty = pinY(e.to, e.toPin);
    const forward = e.to.col > e.from.col;
    const adjacent = e.to.col === e.from.col + 1;
    const override = spec.channels?.[e.net];
    if (forward && adjacent && !override) {
      if (sy === ty) {
        push(e, [[sx, sy], [tx, ty]]);
      } else {
        const xm = lane(e.to.col, e.net);
        push(e, [[sx, sy], [xm, sy], [xm, ty], [tx, ty]]);
      }
      continue;
    }
    // Everything else leaves right, travels along a channel clear of the gates, then enters from the left.
    let cy: number;
    let key: string;
    if (override === "top" || (!override && e.to.col !== e.from.col && !forward)) {
      key = `top|${e.net}`;
      cy = topY - chan(key) * 6;
    } else if (override === "bottom") {
      key = `bottom|${e.net}`;
      cy = bottomY + chan(key) * 6;
    } else if (!forward && e.to.col === e.from.col) {
      const down = e.to.y > e.from.y;
      key = `${down ? "down" : "up"}|${e.from.id}|${e.toPin}`;
      cy = down ? e.from.y + e.from.h + 10 + chan(key) * 6 : e.from.y - 24 - chan(key) * 6;
    } else {
      key = `top|${e.net}`;
      cy = topY - chan(key) * 6;
    }
    const xe = lane(e.from.col + 1, `${e.net}|exit`);
    const xi = lane(e.to.col, `${e.net}|entry`);
    push(e, [[sx, sy], [xe, sy], [xe, cy], [xi, cy], [xi, ty], [tx, ty]]);
  }

  // A dot where a wire leaves its driver towards two or more places.
  const junctions: Junction[] = [];
  for (const [net, lines] of byNet) junctions.push(...junctionsOf(net, lines));

  return {
    nodes: all,
    wires,
    junctions,
    width: MARGIN_X + (cols - 1) * SEQ_COL_PITCH + NODE_W + 56,
    height: bottomY + 26,
  };
}
