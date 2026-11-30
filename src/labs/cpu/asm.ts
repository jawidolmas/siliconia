import { B_OPS, I_OPS, OP, R_OPS } from "./isa";

export class AsmError extends Error {
  constructor(public line: number, msg: string) { super(`Line ${line}: ${msg}`); }
}

const ABI: Record<string, number> = { zero: 0, ra: 1, sp: 2, gp: 3, tp: 4, fp: 8 };
["t0", "t1", "t2"].forEach((n, i) => (ABI[n] = 5 + i));
["s0", "s1"].forEach((n, i) => (ABI[n] = 8 + i));
for (let i = 0; i < 8; i++) ABI["a" + i] = 10 + i;
for (let i = 2; i <= 11; i++) ABI["s" + i] = 16 + i;
for (let i = 3; i <= 6; i++) ABI["t" + i] = 25 + i;

const parseReg = (t: string, line: number) => {
  const m = /^x(\d+)$/.exec(t);
  if (m && +m[1] < 32) return +m[1];
  if (t in ABI) return ABI[t];
  throw new AsmError(line, `Unknown register "${t}". Use x0 to x31 or ABI names like t0, a0.`);
};
const parseImm = (t: string, line: number) => {
  const m = /^([-+]?)(0x[0-9a-f]+|\d+)$/i.exec(t ?? "");
  if (!m) throw new AsmError(line, `Expected a number, got "${t ?? ""}"`);
  return m[1] === "-" ? -Number(m[2]) : Number(m[2]);
};
const parseMem = (t: string, line: number): [number, number] => {
  const m = /^(.*)\((\w+)\)$/.exec(t ?? "");
  if (!m) throw new AsmError(line, `Expected offset(register), like 4(x1), got "${t ?? ""}"`);
  return [m[1].trim() === "" ? 0 : parseImm(m[1].trim(), line), parseReg(m[2], line)];
};
const range = (v: number, lo: number, hi: number, line: number, what: string) => {
  if (v < lo || v > hi) throw new AsmError(line, `${what} ${v} is out of range (${lo} to ${hi})`);
  return v;
};

const u = (n: number) => n >>> 0;
const encR = (f7: number, rs2: number, rs1: number, f3: number, rd: number) => u((f7 << 25) | (rs2 << 20) | (rs1 << 15) | (f3 << 12) | (rd << 7) | OP.R);
const encI = (imm: number, rs1: number, f3: number, rd: number, op: number) => u(((imm & 0xfff) << 20) | (rs1 << 15) | (f3 << 12) | (rd << 7) | op);
const encS = (imm: number, rs2: number, rs1: number) => u((((imm >> 5) & 0x7f) << 25) | (rs2 << 20) | (rs1 << 15) | (2 << 12) | ((imm & 0x1f) << 7) | OP.SW);
const encB = (imm: number, rs2: number, rs1: number, f3: number) =>
  u((((imm >> 12) & 1) << 31) | (((imm >> 5) & 0x3f) << 25) | (rs2 << 20) | (rs1 << 15) | (f3 << 12) | (((imm >> 1) & 0xf) << 8) | (((imm >> 11) & 1) << 7) | OP.B);
const encJ = (imm: number, rd: number) =>
  u((((imm >> 20) & 1) << 31) | (((imm >> 1) & 0x3ff) << 21) | (((imm >> 11) & 1) << 20) | (((imm >> 12) & 0xff) << 12) | (rd << 7) | OP.JAL);

interface Item { name: string; ops: string[]; line: number; text: string }

export function assemble(src: string): { words: number[]; listing: string[] } {
  const items: Item[] = [];
  const labels = new Map<string, number>();
  src.split(/\r?\n/).forEach((raw, i) => {
    let t = raw.replace(/[#;].*$/, "").trim();
    const line = i + 1;
    let m: RegExpExecArray | null;
    while ((m = /^([A-Za-z_]\w*):\s*(.*)$/.exec(t))) {
      if (labels.has(m[1])) throw new AsmError(line, `Label "${m[1]}" is defined twice`);
      labels.set(m[1], items.length);
      t = m[2];
    }
    if (!t) return;
    const sp = t.search(/\s/);
    const name = (sp < 0 ? t : t.slice(0, sp)).toLowerCase();
    const rest = sp < 0 ? "" : t.slice(sp).trim();
    items.push({ name, ops: rest ? rest.split(",").map((s) => s.trim()) : [], line, text: t });
  });

  const words = items.map((it, idx) => {
    let { name, ops } = it;
    const { line } = it;
    if (name === "nop") { name = "addi"; ops = ["x0", "x0", "0"]; }
    else if (name === "li") { name = "addi"; ops = [ops[0], "x0", ops[1]]; }
    else if (name === "mv") { name = "addi"; ops = [ops[0], ops[1], "0"]; }
    else if (name === "j") { name = "jal"; ops = ["x0", ops[0]]; }
    const need = (n: number) => {
      if (ops.length !== n || ops.some((o) => o === undefined)) throw new AsmError(line, `"${name}" takes ${n} operands`);
    };
    const target = (t: string) => (labels.has(t) ? (labels.get(t)! - idx) * 4 : parseImm(t, line));

    if (name in R_OPS) {
      need(3);
      const [f3, f7] = R_OPS[name];
      return encR(f7, parseReg(ops[2], line), parseReg(ops[1], line), f3, parseReg(ops[0], line));
    }
    if (name in I_OPS) {
      need(3);
      const [f3, f7] = I_OPS[name];
      const shift = f3 === 1 || f3 === 5;
      const v = parseImm(ops[2], line);
      const imm = shift ? range(v, 0, 31, line, "Shift amount") | (f7 << 5) : range(v, -2048, 2047, line, "Immediate");
      return encI(imm, parseReg(ops[1], line), f3, parseReg(ops[0], line), OP.I);
    }
    if (name === "lw") {
      need(2);
      const [off, base] = parseMem(ops[1], line);
      return encI(range(off, -2048, 2047, line, "Offset"), base, 2, parseReg(ops[0], line), OP.LW);
    }
    if (name === "sw") {
      need(2);
      const [off, base] = parseMem(ops[1], line);
      return encS(range(off, -2048, 2047, line, "Offset"), parseReg(ops[0], line), base);
    }
    if (name in B_OPS) {
      need(3);
      const off = target(ops[2]);
      if (off % 2) throw new AsmError(line, "Branch offset must be even");
      return encB(range(off, -4096, 4094, line, "Branch offset"), parseReg(ops[1], line), parseReg(ops[0], line), B_OPS[name]);
    }
    if (name === "jal") {
      need(2);
      return encJ(range(target(ops[1]), -1048576, 1048574, line, "Jump offset"), parseReg(ops[0], line));
    }
    if (name === "lui") {
      need(2);
      return u((range(parseImm(ops[1], line), 0, 0xfffff, line, "Upper immediate") << 12) | (parseReg(ops[0], line) << 7) | OP.LUI);
    }
    throw new AsmError(line, `Unknown instruction "${name}"`);
  });

  return { words, listing: items.map((i) => i.text) };
}
