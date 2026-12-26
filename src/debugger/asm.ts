import { CODE_BASE } from "./memmap";
import type { DebugInfo, VarInfo } from "./vars";
import { B_OPS, I_OPS, LOAD_OPS, R_OPS, REG_NAMES, SHIFT_OPS, STORE_OPS, decode, disasm, encode } from "./isa";

export class AsmError extends Error {
  constructor(public line: number, msg: string) {
    super(`Line ${line}: ${msg}`);
  }
}

/** One line of assembly, optionally tagged with the source line (of the C program) it came from. */
export interface AsmLine {
  text: string;
  line?: number;
  /** For a load or store made by indexing a declared array: the array it must stay inside. */
  bound?: VarInfo;
}

/** An assembled program. `srcLines[i]` is the C source line of instruction i, or null for code with no source line. */
export interface Program {
  words: number[];
  /** Disassembly of each real instruction (pseudo-instructions are already expanded). */
  listing: string[];
  srcLines: (number | null)[];
  /** Label name to address. */
  labels: Record<string, number>;
  /** Bytes loaded at DATA_BASE before the program runs: globals with their initial values. */
  data?: number[];
  /** Bytes loaded at RODATA_BASE, read-only: string literals. */
  rodata?: number[];
  /** `bounds[i]` is the array instruction i indexes, or null. */
  bounds?: (VarInfo | null)[];
  /** Variables and frames, when the program came from the C compiler. */
  debug?: DebugInfo;
}

const REGS: Record<string, number> = { fp: 8 };
REG_NAMES.forEach((n, i) => { REGS[n] = i; REGS[`x${i}`] = i; });

const parseReg = (t: string | undefined, line: number) => {
  const k = (t ?? "").trim();
  if (Object.hasOwn(REGS, k)) return REGS[k];
  throw new AsmError(line, `Unknown register "${k}". Use x0 to x31 or ABI names like t0, a0, sp.`);
};
const parseImm = (t: string | undefined, line: number) => {
  const m = /^([-+]?)(0x[0-9a-f]+|\d+)$/i.exec((t ?? "").trim());
  if (!m) throw new AsmError(line, `Expected a number, got "${t ?? ""}"`);
  return m[1] === "-" ? -Number(m[2]) : Number(m[2]);
};
const parseMem = (t: string | undefined, line: number): [number, number] => {
  const m = /^(.*)\(\s*(\w+)\s*\)$/.exec((t ?? "").trim());
  if (!m) throw new AsmError(line, `Expected offset(register), like 4(sp), got "${t ?? ""}"`);
  return [m[1].trim() === "" ? 0 : parseImm(m[1], line), parseReg(m[2], line)];
};
const range = (v: number, lo: number, hi: number, line: number, what: string) => {
  if (v < lo || v > hi) throw new AsmError(line, `${what} ${v} is out of range (${lo} to ${hi})`);
  return v;
};

type Prim = [name: string, ops: string[]];

/** Turn a pseudo-instruction into real ones. Anything else passes through unchanged. */
function expand(name: string, ops: string[], line: number): Prim[] {
  const n = (k: number) => {
    if (ops.length !== k) throw new AsmError(line, `"${name}" takes ${k} operand${k === 1 ? "" : "s"}`);
  };
  switch (name) {
    case "nop": n(0); return [["addi", ["zero", "zero", "0"]]];
    case "li": {
      n(2);
      const v = parseImm(ops[1], line);
      if (v < -2147483648 || v > 4294967295) throw new AsmError(line, `Immediate ${v} does not fit in 32 bits`);
      if (v >= -2048 && v <= 2047) return [["addi", [ops[0], "zero", String(v)]]];
      const w = v | 0;
      const lo = (w << 20) >> 20;
      const hi = ((w - lo) >>> 12) & 0xfffff;
      return [["lui", [ops[0], String(hi)]], ["addi", [ops[0], ops[0], String(lo)]]];
    }
    case "mv": n(2); return [["addi", [ops[0], ops[1], "0"]]];
    case "not": n(2); return [["xori", [ops[0], ops[1], "-1"]]];
    case "neg": n(2); return [["sub", [ops[0], "zero", ops[1]]]];
    case "seqz": n(2); return [["sltiu", [ops[0], ops[1], "1"]]];
    case "snez": n(2); return [["sltu", [ops[0], "zero", ops[1]]]];
    case "beqz": n(2); return [["beq", [ops[0], "zero", ops[1]]]];
    case "bnez": n(2); return [["bne", [ops[0], "zero", ops[1]]]];
    case "blez": n(2); return [["bge", ["zero", ops[0], ops[1]]]];
    case "bgez": n(2); return [["bge", [ops[0], "zero", ops[1]]]];
    case "bltz": n(2); return [["blt", [ops[0], "zero", ops[1]]]];
    case "bgtz": n(2); return [["blt", ["zero", ops[0], ops[1]]]];
    case "bgt": n(3); return [["blt", [ops[1], ops[0], ops[2]]]];
    case "ble": n(3); return [["bge", [ops[1], ops[0], ops[2]]]];
    case "bgtu": n(3); return [["bltu", [ops[1], ops[0], ops[2]]]];
    case "bleu": n(3); return [["bgeu", [ops[1], ops[0], ops[2]]]];
    case "j": n(1); return [["jal", ["zero", ops[0]]]];
    case "call": n(1); return [["jal", ["ra", ops[0]]]];
    case "jr": n(1); return [["jalr", ["zero", ops[0], "0"]]];
    case "ret": n(0); return [["jalr", ["zero", "ra", "0"]]];
    case "jal": return ops.length === 1 ? [["jal", ["ra", ops[0]]]] : [["jal", ops]];
    case "jalr": {
      if (ops.length === 1) return [["jalr", ["ra", ops[0], "0"]]];
      if (ops.length === 2) {
        const [off, base] = parseMem(ops[1], line);
        return [["jalr", [ops[0], REG_NAMES[base], String(off)]]];
      }
      return [["jalr", ops]];
    }
    default: return [[name, ops]];
  }
}

/** Assemble RV32IM text, or lines tagged with the C source line they came from. Labels may share a line with an instruction. */
export function assemble(input: string | AsmLine[]): Program {
  const lines: AsmLine[] = typeof input === "string" ? input.split(/\r?\n/).map((text) => ({ text })) : input;
  const prims: { p: Prim; line: number; src: number | null; bound: VarInfo | null }[] = [];
  const labels = new Map<string, number>();

  lines.forEach((l, i) => {
    const line = i + 1;
    let t = l.text.replace(/[#;].*$/, "").trim();
    let m: RegExpExecArray | null;
    while ((m = /^([A-Za-z_.][\w.:~]*):\s*(.*)$/.exec(t))) {
      if (labels.has(m[1])) throw new AsmError(line, `Label "${m[1]}" is defined twice`);
      labels.set(m[1], prims.length);
      t = m[2];
    }
    if (!t) return;
    const sp = t.search(/\s/);
    const name = (sp < 0 ? t : t.slice(0, sp)).toLowerCase();
    const rest = sp < 0 ? "" : t.slice(sp).trim();
    const ops = rest ? rest.split(",").map((s) => s.trim()) : [];
    for (const p of expand(name, ops, line)) prims.push({ p, line, src: l.line ?? null, bound: l.bound ?? null });
  });

  const words = prims.map(({ p: [name, ops], line }, idx) => {
    const need = (k: number) => {
      if (ops.length !== k || ops.some((o) => o === undefined)) throw new AsmError(line, `"${name}" takes ${k} operand${k === 1 ? "" : "s"}`);
    };
    const target = (t: string) => {
      if (labels.has(t)) return (labels.get(t)! - idx) * 4;
      if (/^[A-Za-z_.]/.test(t)) throw new AsmError(line, `Unknown label "${t}"`);
      return parseImm(t, line);
    };
    if (Object.hasOwn(R_OPS, name)) { need(3); return encode(name, { rd: parseReg(ops[0], line), rs1: parseReg(ops[1], line), rs2: parseReg(ops[2], line) }); }
    if (Object.hasOwn(I_OPS, name)) {
      need(3);
      return encode(name, { rd: parseReg(ops[0], line), rs1: parseReg(ops[1], line), imm: range(parseImm(ops[2], line), -2048, 2047, line, "Immediate") });
    }
    if (Object.hasOwn(SHIFT_OPS, name)) {
      need(3);
      return encode(name, { rd: parseReg(ops[0], line), rs1: parseReg(ops[1], line), imm: range(parseImm(ops[2], line), 0, 31, line, "Shift amount") });
    }
    if (Object.hasOwn(LOAD_OPS, name)) {
      need(2);
      const [off, base] = parseMem(ops[1], line);
      return encode(name, { rd: parseReg(ops[0], line), rs1: base, imm: range(off, -2048, 2047, line, "Offset") });
    }
    if (Object.hasOwn(STORE_OPS, name)) {
      need(2);
      const [off, base] = parseMem(ops[1], line);
      return encode(name, { rs2: parseReg(ops[0], line), rs1: base, imm: range(off, -2048, 2047, line, "Offset") });
    }
    if (Object.hasOwn(B_OPS, name)) {
      need(3);
      const off = target(ops[2]);
      if (off % 2) throw new AsmError(line, "Branch offset must be even");
      return encode(name, { rs1: parseReg(ops[0], line), rs2: parseReg(ops[1], line), imm: range(off, -4096, 4094, line, "Branch offset") });
    }
    if (name === "jal") {
      need(2);
      const off = target(ops[1]);
      if (off % 2) throw new AsmError(line, "Jump offset must be even");
      return encode("jal", { rd: parseReg(ops[0], line), imm: range(off, -1048576, 1048574, line, "Jump offset") });
    }
    if (name === "jalr") {
      need(3);
      return encode("jalr", { rd: parseReg(ops[0], line), rs1: parseReg(ops[1], line), imm: range(parseImm(ops[2], line), -2048, 2047, line, "Offset") });
    }
    if (name === "lui" || name === "auipc") {
      need(2);
      return encode(name, { rd: parseReg(ops[0], line), imm: range(parseImm(ops[1], line), 0, 0xfffff, line, "Upper immediate") << 12 });
    }
    if (name === "ecall") { need(0); return encode("ecall"); }
    throw new AsmError(line, `Unknown instruction "${name}"`);
  });

  return {
    words,
    listing: words.map((w) => disasm(decode(w)!)),
    srcLines: prims.map((p) => p.src),
    bounds: prims.map((p) => p.bound),
    labels: Object.fromEntries([...labels].map(([k, v]) => [k, CODE_BASE + v * 4])),
  };
}
