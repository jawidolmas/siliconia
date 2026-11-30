import type { BaseState, Engine, InspectorRow, SimEvent } from "../../engine/types";

export type RamKind = "sram" | "dram";
export interface RamConfig { kind: RamKind; source: string }
export interface RamOp { kind: "W" | "R" | "REFRESH" | "NOP"; addr: number; data: number; text: string }
export interface RamTrace {
  op: RamOp; wordLine: number | null; data: number | null; read: number | null;
  corrupted: boolean; restored: boolean; refreshed: boolean; decayed: number[];
}
export interface RamState extends BaseState {
  kind: RamKind; cells: number[]; written: boolean[]; lost: boolean[]; age: number[];
  ops: RamOp[]; next: number; error: string | null; last: RamTrace | null;
}

export const WORDS = 16;
/** Illustrative DRAM retention in cycles. Real retention is milliseconds; this is a teaching scale, not a real timing. */
export const RETENTION = 6;
const hex = (n: number, w = 2) => "0x" + n.toString(16).toUpperCase().padStart(w, "0");
const bin4 = (n: number) => n.toString(2).padStart(4, "0");

export const SAMPLE = `# Write two words, read one, refresh, then let a row go stale
W 0x3 0xA5
W 0x4 0x3C
R 0x3
NOP 4
REFRESH
NOP 4
R 0x3
NOP 7
R 0x4
`;

export function parseOps(src: string): RamOp[] {
  const ops: RamOp[] = [];
  src.split(/\r?\n/).forEach((raw, i) => {
    const t = raw.replace(/[#;].*$/, "").trim();
    if (!t) return;
    const [m, ...a] = t.split(/[\s,]+/);
    const name = m.toUpperCase();
    const at = `Line ${i + 1}: `;
    const num = (s: string | undefined, max: number, what: string) => {
      if (s === undefined || !/^(0x[0-9a-f]+|\d+)$/i.test(s)) throw new Error(`${at}${what} must be a number like 5 or 0x5`);
      const v = Number(s);
      if (v > max) throw new Error(`${at}${what} ${s} is too large (max ${max})`);
      return v;
    };
    if (name === "W") {
      if (a.length !== 2) throw new Error(`${at}W takes an address and a value, like: W 0x3 0xA5`);
      ops.push({ kind: "W", addr: num(a[0], WORDS - 1, "Address"), data: num(a[1], 255, "Value"), text: t });
    } else if (name === "R") {
      if (a.length !== 1) throw new Error(`${at}R takes an address, like: R 0x3`);
      ops.push({ kind: "R", addr: num(a[0], WORDS - 1, "Address"), data: 0, text: t });
    } else if (name === "REFRESH") {
      ops.push({ kind: "REFRESH", addr: 0, data: 0, text: "REFRESH" });
    } else if (name === "NOP") {
      const n = a.length ? num(a[0], 64, "Count") : 1;
      if (n < 1) throw new Error(`${at}NOP count must be at least 1`);
      for (let k = 0; k < n; k++) ops.push({ kind: "NOP", addr: 0, data: 0, text: n > 1 ? `NOP (${k + 1} of ${n})` : "NOP" });
    } else {
      throw new Error(`${at}Unknown operation "${m}". Use W, R, REFRESH or NOP.`);
    }
  });
  if (ops.length > 500) throw new Error("Too many operations (max 500)");
  return ops;
}

export const ramEngine: Engine<RamState, RamConfig> = {
  id: "ram-16x8",
  fidelity: "functional",

  init(config) {
    const base = {
      cycle: 0, kind: config.kind, cells: new Array(WORDS).fill(0), written: new Array(WORDS).fill(false),
      lost: new Array(WORDS).fill(false), age: new Array(WORDS).fill(0), next: 0, last: null,
    };
    try {
      const ops = parseOps(config.source);
      return { ...base, ops, error: ops.length === 0 ? "Program is empty. Add at least one operation." : null };
    } catch (e) {
      return { ...base, ops: [], error: e instanceof Error ? e.message : String(e) };
    }
  },

  step(s) {
    const cycle = s.cycle + 1;
    const ev: SimEvent[] = [];
    if (s.error || s.next >= s.ops.length) {
      ev.push({ cycle, component: "ram", kind: "fault", detail: s.error ?? "No operations left to run" });
      return { state: { ...s, cycle }, events: ev, halted: true };
    }
    const op = s.ops[s.next];
    const cells = s.cells.slice(), written = s.written.slice(), lost = s.lost.slice(), age = s.age.slice();
    const decayed: number[] = [];

    if (s.kind === "dram") {
      for (let i = 0; i < WORDS; i++) {
        if (!written[i] || lost[i]) continue;
        age[i]++;
        if (age[i] > RETENTION) {
          lost[i] = true; cells[i] = 0; decayed.push(i);
          ev.push({ cycle, component: "dram cells", kind: "decay", detail: `Row ${hex(i, 1)} was not refreshed for ${age[i]} cycles, its capacitor charge leaked away and the data is lost` });
        }
      }
    }

    const tr: RamTrace = { op, wordLine: null, data: null, read: null, corrupted: false, restored: false, refreshed: false, decayed };
    if (op.kind === "W" || op.kind === "R") {
      tr.wordLine = op.addr;
      ev.push({ cycle, component: "address bus", kind: "address", detail: `Address bus carries ${bin4(op.addr)} (${hex(op.addr, 1)})` });
      ev.push({ cycle, component: "decoder", kind: "decode", detail: `The 4-to-16 decoder raises word line ${op.addr}; only that row is connected to the bit lines` });
    }
    if (op.kind === "W") {
      cells[op.addr] = op.data; written[op.addr] = true; lost[op.addr] = false; age[op.addr] = 0;
      tr.data = op.data;
      ev.push({ cycle, component: "bit lines", kind: "write", detail: `Bit lines are driven with ${hex(op.data)}, row ${op.addr} now stores ${hex(op.data)}` });
    } else if (op.kind === "R") {
      if (lost[op.addr]) {
        tr.corrupted = true; tr.read = cells[op.addr]; tr.data = tr.read;
        ev.push({ cycle, component: "bit lines", kind: "fault", detail: `Read of row ${op.addr} returns ${hex(tr.read)}: the stored value had already decayed` });
      } else {
        tr.read = cells[op.addr]; tr.data = tr.read;
        ev.push({ cycle, component: "bit lines", kind: "read", detail: `Row ${op.addr} drives the bit lines and ${hex(tr.read)} is read${written[op.addr] ? "" : " (this row was never written)"}` });
        if (s.kind === "dram" && written[op.addr]) {
          age[op.addr] = 0; tr.restored = true;
          ev.push({ cycle, component: "sense amplifiers", kind: "restore", detail: `A DRAM read disturbs the charge, so the sense amplifiers rewrite row ${op.addr} and its age resets` });
        }
      }
    } else if (op.kind === "REFRESH") {
      if (s.kind === "dram") {
        for (let i = 0; i < WORDS; i++) if (written[i] && !lost[i]) age[i] = 0;
        tr.refreshed = true;
        ev.push({ cycle, component: "refresh logic", kind: "refresh", detail: "Every row is read and rewritten, so all ages reset to 0" });
      } else {
        ev.push({ cycle, component: "refresh logic", kind: "idle", detail: "SRAM cells are latches and keep their value while powered, so refresh does nothing" });
      }
    } else {
      ev.push({ cycle, component: "ram", kind: "idle", detail: "Idle cycle, no request on the bus" });
    }

    const done = s.next + 1 >= s.ops.length;
    if (done) ev.push({ cycle, component: "ram", kind: "halt", detail: "Program finished" });
    return { state: { ...s, cycle, cells, written, lost, age, next: s.next + 1, last: tr }, events: ev, halted: done };
  },

  inspect(s) {
    const rows: InspectorRow[] = [
      { group: "Memory", name: "type", value: s.kind === "sram" ? "SRAM (6-transistor latch cells)" : "DRAM (1 transistor + 1 capacitor cells)" },
      { group: "Memory", name: "size", value: `${WORDS} words x 8 bits` },
      { group: "Memory", name: "operations run", value: String(s.cycle) },
    ];
    const t = s.last;
    if (t) {
      rows.push({ group: "Last operation", name: "operation", value: t.op.text });
      if (t.wordLine !== null) {
        rows.push({ group: "Buses", name: "address bus", value: `${bin4(t.wordLine)} (${hex(t.wordLine, 1)})` });
        rows.push({ group: "Buses", name: "word line raised", value: String(t.wordLine) });
        rows.push({ group: "Buses", name: "data bus", value: t.data === null ? "-" : hex(t.data) });
      }
      if (t.refreshed) rows.push({ group: "Last operation", name: "refreshed", value: "all rows" });
      if (t.restored) rows.push({ group: "Last operation", name: "row restored by read", value: String(t.wordLine) });
      if (t.corrupted) rows.push({ group: "Last operation", name: "corrupted read", value: "yes, data had decayed" });
    }
    s.cells.forEach((v, i) => {
      if (!s.written[i]) return;
      const state = s.lost[i] ? "LOST" : s.kind === "dram" ? `age ${s.age[i]} of ${RETENTION}` : "holding";
      rows.push({ group: "Written rows", name: `row ${i}`, value: `${s.lost[i] ? "--" : hex(v)}  ${state}` });
    });
    return rows;
  },
};
