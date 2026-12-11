import { gateEval, levels, type Bit, type Gate, type Netlist } from "./netlist";

/**
 * Technology mapping: rebuild a netlist from a smaller set of building blocks, keeping the function.
 * These are real mappers, not hand-drawn variants. The tests prove every result equals the original on every input row.
 */

export type TechId = "std" | "nand" | "nor" | "lut2" | "lut3" | "lut4";

export interface Tech {
  id: TechId;
  title: string;
  short: string;
  blurb: string;
}

export const TECHS: Tech[] = [
  { id: "std", title: "As designed (AND, OR, NOT, XOR)", short: "as designed", blurb: "The textbook gates the circuit was drawn with." },
  {
    id: "nand",
    title: "NAND gates only",
    short: "NAND only",
    blurb: "NAND is universal. NOT is a NAND with its inputs tied together, AND is NAND then NOT, OR is a NAND of inverted inputs, and XOR takes four NANDs. Double inversions are cancelled and identical gates are shared.",
  },
  {
    id: "nor",
    title: "NOR gates only",
    short: "NOR only",
    blurb: "The dual of the NAND mapping. NOT is a NOR with tied inputs, OR is NOR then NOT, AND is a NOR of inverted inputs, and XNOR takes four NORs. Double inversions are cancelled and identical gates are shared.",
  },
  { id: "lut2", title: "2-input lookup tables", short: "LUT2", blurb: "Each LUT stores a 4-bit truth table. The mapper grows a cone of logic from each output until two inputs would be exceeded." },
  { id: "lut3", title: "3-input lookup tables", short: "LUT3", blurb: "Each LUT stores an 8-bit truth table. Bigger LUTs swallow more gates, so fewer cells and fewer levels are needed." },
  { id: "lut4", title: "4-input lookup tables (typical FPGA)", short: "LUT4", blurb: "Each LUT stores a 16-bit truth table, like the basic cell of many FPGAs. Any function of four inputs fits in one." },
];

export const isTech = (s: string): s is TechId => TECHS.some((t) => t.id === s);

export interface Metrics {
  gates: number;
  /** Total gate input pins. Tied inputs count once per pin. */
  pins: number;
  depth: number;
  /** Configuration bits of all LUT cells at their full size, or 0 when the netlist has no LUTs. */
  lutBits: number;
}

/** Counted straight from the netlist. These are not silicon area, power or speed. */
export function metricsOf(nl: Netlist): Metrics {
  const lv = levels(nl);
  return {
    gates: nl.gates.length,
    pins: nl.gates.reduce((s, g) => s + g.in.length, 0),
    depth: Math.max(0, ...nl.gates.map((g) => lv[g.out] ?? 0)),
    lutBits: nl.gates.reduce((s, g) => s + (g.type === "LUT" ? 1 << (g.size ?? g.in.length) : 0), 0),
  };
}

export function mapNetlist(src: Netlist, tech: TechId): Netlist {
  if (tech === "std") return { inputs: [...src.inputs], outputs: [...src.outputs], gates: src.gates.map((g) => ({ ...g, in: [...g.in] })) };
  if (tech === "nand" || tech === "nor") return mapUniversal(src, tech === "nand" ? "NAND" : "NOR");
  return mapLut(src, tech === "lut2" ? 2 : tech === "lut3" ? 3 : 4);
}

function mapUniversal(src: Netlist, kind: "NAND" | "NOR"): Netlist {
  interface Cell {
    ins: string[];
    owner: string;
  }
  const cells: Cell[] = [];
  const cache = new Map<string, string>();
  const inv = new Map<string, string>();
  let owner = "";
  const id = (k: number) => `~${k}`;

  /** The one gate type we are allowed to use. Identical gates are built once. */
  const prim = (ins: string[]): string => {
    const key = [...ins].sort().join(",");
    const hit = cache.get(key);
    if (hit) return hit;
    cells.push({ ins, owner });
    const net = id(cells.length - 1);
    cache.set(key, net);
    return net;
  };
  /** For a net made by not(), the net it inverts. */
  const negOf = new Map<string, string>();
  const not = (a: string): string => {
    const known = inv.get(a);
    if (known) return known;
    const c = prim([a, a]);
    inv.set(a, c);
    inv.set(c, a);
    negOf.set(c, a);
    return c;
  };
  const and = (i: string[]) => (kind === "NAND" ? not(prim(i)) : prim(i.map(not)));
  const or = (i: string[]) => (kind === "NAND" ? prim(i.map(not)) : not(prim(i)));
  const four = (a: string, b: string) => {
    const t = prim([a, b]);
    return prim([prim([a, t]), prim([b, t])]);
  };
  /**
   * XOR or XNOR from four gates. XOR(not x, y) is XNOR(x, y), so when an input is an inverter we look through it,
   * which often saves an inverter. "natural" is what four gates give directly: XOR for NAND, XNOR for NOR.
   */
  const parity = (a: string, b: string, flip: boolean) => {
    const a2 = negOf.get(a) ?? a;
    const b2 = negOf.get(b) ?? b;
    const p = (a2 !== a ? 1 : 0) ^ (b2 !== b ? 1 : 0);
    if (p === (flip ? 1 : 0)) return four(a2, b2);
    return p === 1 ? four(a, b) : not(four(a2, b2));
  };
  const xor = (a: string, b: string) => parity(a, b, kind === "NOR");
  const xnor = (a: string, b: string) => parity(a, b, kind === "NAND");

  const m = new Map<string, string>(src.inputs.map((i) => [i, i]));
  const of = (n: string) => m.get(n) as string;
  for (const g of src.gates) {
    owner = g.out;
    const i = g.in.map(of);
    let net: string;
    switch (g.type) {
      case "NOT": net = not(i[0] as string); break;
      case "AND": net = and(i); break;
      case "OR": net = or(i); break;
      case "NAND": net = kind === "NAND" ? prim(i) : not(and(i)); break;
      case "NOR": net = kind === "NOR" ? prim(i) : not(or(i)); break;
      case "XOR": net = xor(i[0] as string, i[1] as string); break;
      case "XNOR": net = xnor(i[0] as string, i[1] as string); break;
      default: throw new Error(`cannot map ${g.type} to ${kind} gates`);
    }
    m.set(g.out, net);
  }

  // Keep only cells that feed an output.
  const live = new Set<string>();
  const mark = (n: string) => {
    if (!n.startsWith("~") || live.has(n)) return;
    live.add(n);
    for (const x of cells[Number(n.slice(1))]?.ins ?? []) mark(x);
  };
  for (const o of src.outputs) mark(of(o));

  // Name cells after the source gate they implement. Outputs first, so they keep their own names.
  const names = new Map<string, string>();
  const used = new Set<string>(src.inputs);
  const claim = (net: string, name: string) => {
    if (!net.startsWith("~") || !live.has(net) || names.has(net) || used.has(name)) return;
    names.set(net, name);
    used.add(name);
  };
  for (const o of src.outputs) claim(of(o), o);
  for (const o of src.outputs) if (names.get(of(o)) !== o) throw new Error(`output ${o} shares its gate with another net`);
  for (const g of src.gates) claim(of(g.out), g.out);
  const count = new Map<string, number>();
  const final = (n: string) => names.get(n) ?? n;
  cells.forEach((c, k) => {
    const n = id(k);
    if (!live.has(n) || names.has(n)) return;
    let j = (count.get(c.owner) ?? 0) + 1;
    while (used.has(`${c.owner}_${j}`)) j++;
    count.set(c.owner, j);
    names.set(n, `${c.owner}_${j}`);
    used.add(`${c.owner}_${j}`);
  });

  const gates: Gate[] = [];
  cells.forEach((c, k) => {
    const n = id(k);
    if (live.has(n)) gates.push({ type: kind, out: final(n), in: c.ins.map(final) });
  });
  return { inputs: [...src.inputs], outputs: [...src.outputs], gates };
}

/** Split gates with more than two inputs into trees of two-input gates, so a small LUT can still swallow them. */
function decompose(src: Netlist): Netlist {
  const gates: Gate[] = [];
  for (const g of src.gates) {
    if (g.in.length <= 2) {
      gates.push({ ...g, in: [...g.in] });
      continue;
    }
    const base = g.type === "NAND" ? "AND" : g.type === "NOR" ? "OR" : g.type;
    const invert = g.type === "NAND" || g.type === "NOR";
    let level = [...g.in];
    let k = 0;
    while (level.length > 1) {
      const next: string[] = [];
      for (let i = 0; i < level.length; i += 2) {
        const a = level[i] as string;
        const b = level[i + 1];
        if (b === undefined) next.push(a);
        else {
          const last = level.length === 2 && !invert;
          const out = last ? g.out : `${g.out}_${++k}`;
          gates.push({ type: base, out, in: [a, b] });
          next.push(out);
        }
      }
      level = next;
    }
    if (invert) gates.push({ type: "NOT", out: g.out, in: [level[0] as string] });
  }
  return { inputs: src.inputs, outputs: src.outputs, gates };
}

function mapLut(src: Netlist, k: number): Netlist {
  const two = decompose(src);
  const gateOf = new Map(two.gates.map((g) => [g.out, g]));
  const rank = new Map<string, number>();
  two.inputs.forEach((n, i) => rank.set(n, i));
  two.gates.forEach((g, i) => rank.set(g.out, two.inputs.length + i));
  const byRank = (a: string, b: string) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0);

  const fanout = new Map<string, number>();
  for (const g of two.gates) for (const n of g.in) fanout.set(n, (fanout.get(n) ?? 0) + 1);
  for (const o of two.outputs) fanout.set(o, (fanout.get(o) ?? 0) + 1);

  interface Cut {
    leaves: string[];
    flow: number;
    depth: number;
  }
  const flowOf = new Map<string, number>();
  const depthOf = new Map<string, number>();
  const cutsOf = new Map<string, Cut[]>();
  const chosen = new Map<string, Cut>();
  const measure = (leaves: string[]): Cut => ({
    leaves,
    flow: 1 + leaves.reduce((s, l) => s + (flowOf.get(l) ?? 0) / Math.max(1, fanout.get(l) ?? 1), 0),
    depth: 1 + Math.max(0, ...leaves.map((l) => depthOf.get(l) ?? 0)),
  });

  // Every way to cover each gate with a cone of at most k inputs, then the cheapest one by area flow.
  for (const g of two.gates) {
    const options = g.in.map((n) => [[n], ...(cutsOf.get(n) ?? []).map((c) => c.leaves)]);
    let combos: string[][] = [[]];
    for (const opts of options) {
      const next: string[][] = [];
      for (const base of combos) {
        for (const o of opts) {
          const u = [...new Set([...base, ...o])];
          if (u.length <= k) next.push(u.sort(byRank));
        }
      }
      combos = next;
    }
    const seen = new Set<string>();
    let cuts = combos.filter((c) => !seen.has(c.join()) && seen.add(c.join())).map(measure);
    cuts.sort((a, b) => a.flow - b.flow || a.depth - b.depth || a.leaves.length - b.leaves.length);
    cuts = cuts.filter((c, i) => !cuts.slice(0, i).some((d) => d.leaves.every((l) => c.leaves.includes(l)))).slice(0, 16);
    cutsOf.set(g.out, cuts);
    const best = cuts[0] as Cut;
    chosen.set(g.out, best);
    flowOf.set(g.out, best.flow);
    depthOf.set(g.out, best.depth);
  }

  const value = (net: string, known: Map<string, Bit>): Bit => {
    const hit = known.get(net);
    if (hit !== undefined) return hit;
    const g = gateOf.get(net) as Gate;
    const v = gateEval(g.type, g.in.map((n) => value(n, known)));
    known.set(net, v);
    return v;
  };

  const built = new Map<string, Gate>();
  const queue = [...two.outputs];
  while (queue.length) {
    const root = queue.shift() as string;
    if (built.has(root) || !gateOf.has(root)) continue;
    const ins = (chosen.get(root) as Cut).leaves;
    let lut = 0;
    for (let row = 0; row < 1 << ins.length; row++) {
      const known = new Map<string, Bit>();
      ins.forEach((n, j) => known.set(n, ((row >> (ins.length - 1 - j)) & 1) as Bit));
      lut |= value(root, known) << row;
    }
    built.set(root, { type: "LUT", out: root, in: [...ins], lut, size: k });
    for (const n of ins) if (gateOf.has(n)) queue.push(n);
  }
  const gates = two.gates.filter((g) => built.has(g.out)).map((g) => built.get(g.out) as Gate);
  return { inputs: [...src.inputs], outputs: [...src.outputs], gates };
}
