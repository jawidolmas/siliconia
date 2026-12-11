import type { GridSpec, MacroSpec } from "../logic/gridLayout";
import type { Bit, Gate, GateType, Netlist } from "../logic/netlist";

export type Sig = Record<string, Bit>;

export interface Scenario {
  name: string;
  /** One string of 0 and 1 per data input, one character per tick. */
  stim: Record<string, string>;
}

export interface WatchedNet {
  net: string;
  label: string;
}

export interface Element {
  id: string;
  title: string;
  group: "Latches" | "Flip-flops";
  summary: string;
  /** Data inputs. A clocked element also has a CLK input that the engine generates. */
  data: string[];
  clocked: boolean;
  netlist: Netlist;
  /** Every net that is not listed is 0 at power-on. Chosen so the circuit is stable before the first tick. */
  powerOn: Sig;
  /** Nets drawn on the timing diagram, besides the inputs. */
  watch: WatchedNet[];
  scenarios: Scenario[];
  grid: GridSpec;
  /** One sentence for the "What happened" panel, from real values only. */
  describe(c: { prevIn: Sig; inp: Sig; prev: Sig; nets: Sig; unknown: string[] }): string;
}

const G = (type: GateType, out: string, ...ins: string[]): Gate => ({ type, out, in: ins });
const rep = (s: string, n = 16) => s.padEnd(n, s.slice(-1) || "0").slice(0, n);

const q = (n: Sig) => `Q = ${n.Q ?? 0}`;

const srNor: Element = {
  id: "sr-nor",
  title: "SR latch (NOR gates)",
  group: "Latches",
  summary: "Two NOR gates feed each other, so the pair remembers one bit. S sets Q to 1, R resets it to 0. S = R = 1 is forbidden: both outputs drop to 0 and, if both inputs are released together, the latch races.",
  data: ["S", "R"],
  clocked: false,
  netlist: { inputs: ["S", "R"], outputs: ["Q", "Qn"], gates: [G("NOR", "Q", "R", "Qn"), G("NOR", "Qn", "Q", "S")] },
  powerOn: { Q: 0, Qn: 1 },
  watch: [{ net: "Q", label: "Q" }, { net: "Qn", label: "Q̅" }],
  scenarios: [
    { name: "Set, hold, reset", stim: { S: rep("0010000000000000"), R: rep("0000001000000000") } },
    { name: "Forbidden, released one at a time", stim: { S: rep("0011100000000000"), R: rep("0011110000000000") } },
    { name: "Forbidden, released together (race)", stim: { S: rep("0011000000000000"), R: rep("0011000000000000") } },
  ],
  grid: { pos: { S: [0, 1], R: [0, 0], Q: [1, 0], Qn: [1, 1], "out:Q": [2, 0], "out:Qn": [2, 1] } },
  describe: ({ inp, nets, unknown }) => {
    if (unknown.length) return "S and R were released together. Both gates flip back and forth every gate delay, so Q is undefined. A real latch settles to either state.";
    if (inp.S && inp.R) return "S and R are both 1, so both NOR gates output 0. Q and Q̅ are equal, which a latch must never show.";
    if (inp.S) return `S = 1 sets the latch: ${q(nets)}.`;
    if (inp.R) return `R = 1 resets the latch: ${q(nets)}.`;
    return `S = R = 0, so the latch holds its bit: ${q(nets)}.`;
  },
};

const srNand: Element = {
  id: "sr-nand",
  title: "SR latch (NAND gates, active low)",
  group: "Latches",
  summary: "The same loop built from NAND gates. Inputs are active low: pulling nS to 0 sets Q, pulling nR to 0 resets it, and both high means hold. nS = nR = 0 is forbidden.",
  data: ["nS", "nR"],
  clocked: false,
  netlist: { inputs: ["nS", "nR"], outputs: ["Q", "Qn"], gates: [G("NAND", "Q", "nS", "Qn"), G("NAND", "Qn", "Q", "nR")] },
  powerOn: { Q: 1, Qn: 0 },
  watch: [{ net: "Q", label: "Q" }, { net: "Qn", label: "Q̅" }],
  scenarios: [
    { name: "Reset, hold, set", stim: { nS: rep("1111110111111111"), nR: rep("1101111111111111") } },
    { name: "Forbidden, released together (race)", stim: { nS: rep("1100111111111111"), nR: rep("1100111111111111") } },
  ],
  grid: { pos: { nS: [0, 0], nR: [0, 1], Q: [1, 0], Qn: [1, 1], "out:Q": [2, 0], "out:Qn": [2, 1] } },
  describe: ({ inp, nets, unknown }) => {
    if (unknown.length) return "nS and nR were released together. The gates race, so Q is undefined.";
    if (!inp.nS && !inp.nR) return "nS and nR are both 0, so both NAND gates output 1. Q and Q̅ are equal, which a latch must never show.";
    if (!inp.nS) return `nS = 0 sets the latch: ${q(nets)}.`;
    if (!inp.nR) return `nR = 0 resets the latch: ${q(nets)}.`;
    return `Both inputs are high, so the latch holds: ${q(nets)}.`;
  },
};

const gatedSr: Element = {
  id: "gated-sr",
  title: "Gated SR latch",
  group: "Latches",
  summary: "Two extra NAND gates open the SR latch only while CLK is high. While CLK is low, S and R are ignored. With CLK high, S = R = 1 is still forbidden.",
  data: ["S", "R"],
  clocked: true,
  netlist: {
    inputs: ["S", "CLK", "R"],
    outputs: ["Q", "Qn"],
    gates: [G("NAND", "a", "S", "CLK"), G("NAND", "b", "CLK", "R"), G("NAND", "Q", "a", "Qn"), G("NAND", "Qn", "Q", "b")],
  },
  powerOn: { a: 1, b: 1, Q: 0, Qn: 1 },
  watch: [{ net: "Q", label: "Q" }, { net: "Qn", label: "Q̅" }],
  scenarios: [
    { name: "Set and reset while enabled", stim: { S: rep("0001100000000000"), R: rep("0000000011000000") } },
    { name: "Ignored while CLK is low", stim: { S: rep("1100000011000000"), R: rep("0000110000000000") } },
  ],
  grid: { pos: { S: [0, 0], CLK: [0, 1], R: [0, 2], a: [1, 0], b: [1, 2], Q: [2, 0.5], Qn: [2, 1.5], "out:Q": [3, 0.5], "out:Qn": [3, 1.5] } },
  describe: ({ inp, nets, unknown }) => {
    if (unknown.length) return "CLK closed while S and R were both 1. The latch races, so Q is undefined.";
    if (!inp.CLK) return `CLK is low, so S and R are blocked and the latch holds: ${q(nets)}.`;
    if (inp.S && inp.R) return "CLK is high and S = R = 1: both outputs go to 1, which is forbidden.";
    if (inp.S) return `CLK is high and S = 1, so the latch sets: ${q(nets)}.`;
    if (inp.R) return `CLK is high and R = 1, so the latch resets: ${q(nets)}.`;
    return `CLK is high but S = R = 0, so the latch holds: ${q(nets)}.`;
  },
};

const dLatch: Element = {
  id: "d-latch",
  title: "D latch (level-sensitive)",
  group: "Latches",
  summary: "A gated SR latch with S = D and R = not D, so the forbidden case cannot happen. While CLK is high the latch is transparent and Q follows D. When CLK falls, Q keeps the last value.",
  data: ["D"],
  clocked: true,
  netlist: {
    inputs: ["D", "CLK"],
    outputs: ["Q", "Qn"],
    gates: [G("NOT", "nD", "D"), G("NAND", "a", "D", "CLK"), G("NAND", "b", "CLK", "nD"), G("NAND", "Q", "a", "Qn"), G("NAND", "Qn", "Q", "b")],
  },
  powerOn: { nD: 1, a: 1, b: 1, Q: 0, Qn: 1 },
  watch: [{ net: "Q", label: "Q" }, { net: "Qn", label: "Q̅" }],
  scenarios: [
    { name: "Follows D while CLK is high", stim: { D: rep("0010110101010000") } },
    { name: "Holds while CLK is low", stim: { D: rep("0100010101000100") } },
  ],
  grid: { pos: { D: [0, 0], CLK: [0, 1], nD: [1, 2], a: [2, 0], b: [2, 2], Q: [3, 0.5], Qn: [3, 1.5], "out:Q": [4, 0.5], "out:Qn": [4, 1.5] } },
  describe: ({ inp, nets }) => (inp.CLK ? `CLK is high, so the latch is transparent: Q follows D = ${inp.D}, ${q(nets)}.` : `CLK is low, so the latch is opaque and holds ${q(nets)} whatever D does.`),
};

const dffGates = (d: string): Gate[] => [
  G("NOT", "nD", d),
  G("NOT", "nCLK", "CLK"),
  G("NAND", "ma", d, "nCLK"),
  G("NAND", "mb", "nCLK", "nD"),
  G("NAND", "mQ", "ma", "mQn"),
  G("NAND", "mQn", "mQ", "mb"),
  G("NAND", "sa", "mQ", "CLK"),
  G("NAND", "sb", "mQn", "CLK"),
  G("NAND", "Q", "sa", "Qn"),
  G("NAND", "Qn", "Q", "sb"),
];
const DFF_POWER: Sig = { nD: 1, nCLK: 1, ma: 1, mb: 0, mQ: 0, mQn: 1, sa: 1, sb: 1, Q: 0, Qn: 1 };
const DFF_NETS = ["nD", "nCLK", "ma", "mb", "mQ", "mQn", "sa", "sb", "Q", "Qn"];

const dFlop: Element = {
  id: "d-ff",
  title: "D flip-flop (master-slave, rising edge)",
  group: "Flip-flops",
  summary: "Two D latches in series with opposite clock phases. The master follows D while CLK is low, the slave copies the master while CLK is high, so Q changes only at the rising edge.",
  data: ["D"],
  clocked: true,
  netlist: { inputs: ["D", "CLK"], outputs: ["Q", "Qn"], gates: dffGates("D") },
  powerOn: DFF_POWER,
  watch: [{ net: "mQ", label: "master" }, { net: "Q", label: "Q" }, { net: "Qn", label: "Q̅" }],
  scenarios: [
    { name: "Samples D on each rising edge", stim: { D: rep("0100110100101100") } },
    { name: "D changes while CLK is high are ignored", stim: { D: rep("0011010010110100") } },
  ],
  grid: {
    pos: { D: [0, 0], CLK: [0, 1], nD: [1, 2], nCLK: [1, 1], ma: [2, 0], mb: [2, 2], mQ: [3, 0.5], mQn: [3, 1.5], sa: [4, 0], sb: [4, 2], Q: [5, 0.5], Qn: [5, 1.5], "out:Q": [6, 0.5], "out:Qn": [6, 1.5] },
    channels: { CLK: "bottom" },
  },
  describe: ({ prevIn, inp, prev, nets }) => {
    if (!prevIn.CLK && inp.CLK) return `Rising edge: the master closes holding D = ${nets.mQ}, the slave opens and copies it, so ${q(nets)}${prev.Q !== nets.Q ? " (changed)" : " (unchanged)"}.`;
    if (inp.CLK) return `CLK is high: the master is closed, so D is ignored. The slave is open and Q = ${nets.Q}.`;
    return `CLK is low: the master follows D = ${inp.D} and the slave holds ${q(nets)}.`;
  },
};

const dffMacro = (inPins: { net: string; label: string }[]): MacroSpec => ({
  id: "dff",
  title: "D flip-flop",
  gates: DFF_NETS,
  inPins,
  outPins: [{ net: "Q", label: "Q" }, { net: "Qn", label: "Q̅" }],
  members: DFF_NETS,
  h: 108,
});

const tFlop: Element = {
  id: "t-ff",
  title: "T flip-flop",
  group: "Flip-flops",
  summary: "A D flip-flop whose input is D = T xor Q. When T = 1 the output toggles on every rising edge, so Q switches at half the clock rate. When T = 0 it holds.",
  data: ["T"],
  clocked: true,
  netlist: { inputs: ["T", "CLK"], outputs: ["Q", "Qn"], gates: [G("XOR", "dd", "T", "Q"), ...dffGates("dd")] },
  powerOn: { dd: 0, ...DFF_POWER, nD: 1 },
  watch: [{ net: "Q", label: "Q" }, { net: "Qn", label: "Q̅" }],
  scenarios: [
    { name: "Toggle every edge, then hold", stim: { T: rep("0111000001110000") } },
    { name: "Divide the clock by two", stim: { T: rep("1111111111111111") } },
  ],
  grid: {
    pos: { T: [0, 0], CLK: [0, 1], dd: [1, 0], dff: [2, 0.5], "out:Q": [3, 0.5], "out:Qn": [3, 1.5] },
    macros: [dffMacro([{ net: "dd", label: "D" }, { net: "CLK", label: "CLK" }])],
    channels: { Q: "top", CLK: "bottom" },
  },
  describe: ({ prevIn, inp, prev, nets }) => {
    if (!prevIn.CLK && inp.CLK) return inp.T ? `Rising edge with T = 1: Q toggles from ${prev.Q} to ${nets.Q}.` : `Rising edge with T = 0: Q holds ${q(nets)}.`;
    return `No rising edge, so Q holds. ${q(nets)}.`;
  },
};

const jkFlop: Element = {
  id: "jk-ff",
  title: "JK flip-flop",
  group: "Flip-flops",
  summary: "A D flip-flop with D = J·Q̅ + K̅·Q. J = 1 sets, K = 1 resets, J = K = 1 toggles, and J = K = 0 holds. It is the SR latch with the forbidden case turned into a useful one.",
  data: ["J", "K"],
  clocked: true,
  netlist: {
    inputs: ["J", "K", "CLK"],
    outputs: ["Q", "Qn"],
    gates: [G("NOT", "nK", "K"), G("AND", "u", "J", "Qn"), G("AND", "v", "Q", "nK"), G("OR", "dd", "u", "v"), ...dffGates("dd")],
  },
  powerOn: { nK: 1, u: 0, v: 0, dd: 0, ...DFF_POWER },
  watch: [{ net: "Q", label: "Q" }, { net: "Qn", label: "Q̅" }],
  scenarios: [
    { name: "Set, hold, reset, toggle", stim: { J: rep("0100000001110000"), K: rep("0000010001110000") } },
    { name: "J = K = 1 toggles every edge", stim: { J: rep("1111111111111111"), K: rep("1111111111111111") } },
  ],
  grid: {
    pos: { J: [0, 0], K: [0, 1], CLK: [0, 2], nK: [1, 1], u: [2, 0], v: [2, 1], dd: [3, 0.5], dff: [4, 1], "out:Q": [5, 1], "out:Qn": [5, 2] },
    macros: [dffMacro([{ net: "dd", label: "D" }, { net: "CLK", label: "CLK" }])],
    channels: { Q: "top", Qn: "top", CLK: "bottom" },
  },
  describe: ({ prevIn, inp, prev, nets }) => {
    if (!(!prevIn.CLK && inp.CLK)) return `No rising edge, so Q holds. ${q(nets)}.`;
    const what = inp.J && inp.K ? "toggles" : inp.J ? "sets" : inp.K ? "resets" : "holds";
    return `Rising edge with J K = ${inp.J}${inp.K}: Q ${what}, from ${prev.Q} to ${nets.Q}.`;
  },
};

export const ELEMENTS: Element[] = [srNor, srNand, gatedSr, dLatch, dFlop, tFlop, jkFlop];
export const DEFAULT_ELEMENT = "d-ff";

export function getElement(id: string): Element {
  return ELEMENTS.find((e) => e.id === id) ?? (ELEMENTS.find((e) => e.id === DEFAULT_ELEMENT) as Element);
}
