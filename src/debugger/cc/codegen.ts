import type { AsmLine } from "../asm";
import { ARRAY_GUARD, DATA_BASE, RODATA_BASE } from "../memmap";
import type { VarInfo } from "../vars";
import { constEval } from "./consteval";
import { CompileError } from "./lexer";
import type { DeclItem, Expr, Func, Init, MemberInit, Stmt, Unit } from "./parser";
import { BOOL, CHAR, INT, UINT, VOID, array, incomplete, isBool, isInteger, isPtr, isRef, managed, ptr, same, sizeOf, staysUnsigned, typeName, type StructType, type Type } from "./types";

interface Sig { ret: Type; params: Type[] }
/** Built-in functions and the environment call each one makes. */
export const BUILTINS: Record<string, Sig & { num: number }> = {
  print_int: { num: 1, ret: VOID, params: [INT] },
  putchar: { num: 2, ret: INT, params: [INT] },
  print_str: { num: 3, ret: VOID, params: [ptr(CHAR)] },
  malloc: { num: 4, ret: ptr(VOID), params: [INT] },
  free: { num: 5, ret: VOID, params: [ptr(VOID)] },
  print_uint: { num: 7, ret: VOID, params: [UINT] },
  realloc: { num: 8, ret: ptr(VOID), params: [ptr(VOID), INT] },
  calloc: { num: 6, ret: ptr(VOID), params: [INT, INT] },
  exit: { num: 93, ret: VOID, params: [INT] },
};

/** Environment calls behind `new` and `delete`. They are not functions a program can call by name. */
const SYS = { new: 10, delete: 11, liveSize: 12 };

const ARITH: Record<string, string> = { "+": "add", "-": "sub", "*": "mul", "/": "div", "%": "rem", "&": "and", "|": "or", "^": "xor", "<<": "sll", ">>": "sra" };
const CMP = new Set(["<", ">", "<=", ">=", "==", "!="]);

type Sym = { kind: "local"; off: number; type: Type; info: VarInfo } | { kind: "global"; addr: number; type: Type; info: VarInfo }
  /** A member of the object a member function was called on. */
  | { kind: "field"; off: number; type: Type };
/** One scalar inside a variable and what it starts as. */
interface Leaf { off: number; type: Type; value: Expr | number }
const LVALUE_KINDS = new Set(["var", "deref", "index", "member"]);
/** False for a member of a struct that only exists as a temporary value, such as `make().x`. It cannot be changed. */
const isObject = (e: Expr): boolean => (e.k === "member" ? e.arrow || isObject(e.base) : LVALUE_KINDS.has(e.k));
/** `cont` is null in a switch that is not inside a loop. */
/** `brkDepth` and `contDepth` say how many scopes stay open after the jump. */
interface Loop { brk: string; cont: string | null; brkDepth: number; contDepth: number }
/** A local object whose destructor runs when its scope ends. */
interface Owned { off: number; type: Type }
/** A variable whose scope is known only as labels until the program is assembled. */
export interface PendingVar { info: VarInfo; from: string; to: string }
export interface PendingFunc { name: string; frameAt: string; bodyAt: string; leaveAt: string; vars: PendingVar[] }

const fits = (off: number) => off >= -2048 && off <= 2047;
const ld = (t: Type) => (t.k === "char" ? (t.unsigned ? "lbu" : "lb") : t.k === "short" ? (t.unsigned ? "lhu" : "lh") : "lw");
const st = (t: Type) => (t.k === "char" ? "sb" : t.k === "short" ? "sh" : "sw");
/** `char` and `short` are narrower than a register, so a value stored in one must be cut to size. */
const narrow = (t: Type) => t.k === "char" || t.k === "short";

/**
 * Straightforward, unoptimised code, in the style of `gcc -O0`: every variable lives in memory, every expression
 * result goes through a0, and temporaries are pushed on the stack. That is deliberate: a student can read the stack
 * frame, and every instruction carries the C line that produced it.
 */
export class CodeGen {
  /** Initial image of the globals, loaded at DATA_BASE. */
  readonly data: number[] = [];
  /** String literals, loaded at RODATA_BASE. */
  readonly rodata: number[] = [];
  /** Debug information, with instruction addresses still as label names. */
  readonly globalVars: VarInfo[] = [];
  readonly funcVars: PendingFunc[] = [];
  private fnVars: PendingVar[] = [];
  private open: PendingVar[][] = [];
  private out: AsmLine[] = [];
  private cur: AsmLine[] = [];
  private labelN = 0;
  private sigs = new Map<string, Sig & { defined: boolean; line: number }>();
  private globals = new Map<string, Sym>();
  private strings = new Map<string, number>();
  private scopes: Map<string, Sym>[] = [];
  private loops: Loop[] = [];
  private owned: Owned[][] = [];
  private frame = 8;
  private fn!: Func;
  /** In a function that returns a struct: the slot holding where the caller wants the result. */
  private retSlot = 0;
  /** The caller's room for the struct each call returns, one per place in the source. */
  private temps = new Map<Expr, number>();

  constructor(private unit: Unit) {}

  private err(line: number, msg: string): never { throw new CompileError(line, 1, msg); }
  private emit(text: string, line: number, bound?: VarInfo) { this.cur.push(bound ? { text, line, bound } : { text, line }); }
  private label(name: string) { this.cur.push({ text: `${name}:` }); }
  private fresh(tag: string) { return `.L${++this.labelN}_${tag}`; }
  /** Run code generation and throw its output away, to learn a type without emitting anything. */
  private scratch<T>(f: () => T): T {
    const saved = this.cur;
    this.cur = [];
    try { return f(); } finally { this.cur = saved; }
  }

  generate(): AsmLine[] {
    for (const f of this.unit.funcs) this.register(f);
    this.layoutGlobals();
    const main = this.sigs.get("main");
    if (!main || !main.defined) this.err(1, 'The program has no "main" function');
    if (main.params.length) this.err(main.line, '"main" takes no parameters in this compiler');
    this.out.push({ text: "_start:" }, { text: "jal ra, main" }, { text: `li a7, ${BUILTINS.exit.num}` }, { text: "ecall" });
    for (const f of this.unit.funcs) if (f.body) this.func(f);
    for (const [name, s] of this.sigs) if (!s.defined) this.err(s.line, `Function "${name}" is declared but never defined`);
    return this.out;
  }

  private register(f: Func) {
    if (Object.hasOwn(BUILTINS, f.name)) this.err(f.line, `"${f.name}" is a built-in function and cannot be redefined`);
    const params = f.params.map((p) => p.type);
    for (const t of [f.ret, ...params]) {
      if (t.k === "struct" && managed(t)) this.err(f.line, `${typeName(t)} has a constructor or destructor, so it cannot be passed or returned by value. Use a reference or a pointer.`);
    }
    if (f.owner) params.unshift(ptr(f.owner));
    if (f.ret.k === "struct") {
      if (f.name === "main") this.err(f.line, '"main" returns int, not a struct');
      if (params.length > 7) this.err(f.line, `"${f.name}" returns a struct, which uses one register, so it can take at most 7 parameters`);
    }
    const have = this.sigs.get(f.name);
    if (!have) { this.sigs.set(f.name, { ret: f.ret, params, defined: !!f.body, line: f.line }); return; }
    if (!same(have.ret, f.ret) || have.params.length !== params.length || params.some((p, i) => !same(p, have.params[i]))) {
      this.err(f.line, `Conflicting declarations of "${f.name}": the return type or parameters differ from the earlier one`);
    }
    if (f.body && have.defined) this.err(f.line, `Function "${f.name}" is defined twice`);
    if (f.body) have.defined = true;
  }

  // ---- static data
  /** Reserve `size` zeroed bytes in a buffer, 4-aligned, and return the offset. */
  private reserve(buf: number[], size: number): number {
    while (buf.length % 4) buf.push(0);
    const at = buf.length;
    for (let i = 0; i < size; i++) buf.push(0);
    return at;
  }
  private intern(s: string): number {
    const have = this.strings.get(s);
    if (have !== undefined) return have;
    const addr = RODATA_BASE + this.rodata.length;
    for (const c of s) this.rodata.push(c.charCodeAt(0) & 0xff);
    this.rodata.push(0);
    this.strings.set(s, addr);
    return addr;
  }
  private resolveArray(d: DeclItem): Type {
    const t = d.type;
    if (t.k !== "array" || t.n >= 0) return t;
    const init = d.init;
    if (!init) this.err(d.line, `The array "${d.name}" needs a size or an initialiser, like ${d.name}[3] or ${d.name}[] = {1, 2, 3}`);
    if (init.k === "list") {
      if (!init.items.length) this.err(d.line, `The array "${d.name}" needs at least one element`);
      return array(t.of, init.items.length);
    }
    if (t.of.k === "char" && init.e.k === "str") return array(t.of, init.e.s.length + 1);
    return this.err(d.line, `The array "${d.name}" needs a size or an initialiser list like {1, 2, 3}`);
  }

  private layoutGlobals() {
    for (const d of this.unit.globals) {
      if (this.globals.has(d.name) || this.sigs.has(d.name) || Object.hasOwn(BUILTINS, d.name)) this.err(d.line, `"${d.name}" is already declared`);
      this.globals.set(d.name, this.place(d));
    }
  }
  /** Give a global, or a `static` local, its place in the data image. */
  private place(d: DeclItem): Extract<Sym, { kind: "global" }> {
    if (managed(d.type)) this.err(d.line, `A global or static object with a constructor or destructor is not supported: "${d.name}"`);
    if (isRef(d.type)) this.err(d.line, `A global or static reference is not supported: "${d.name}"`);
    const type = this.resolveArray(d);
    const guard = type.k === "array" ? ARRAY_GUARD : 0;
    if (guard) this.reserve(this.data, guard);
    const at = this.reserve(this.data, sizeOf(type));
    if (guard) this.reserve(this.data, guard);
    this.globalInit(d, type).forEach((b, i) => { this.data[at + i] = b; });
    const info: VarInfo = { name: d.name, type, line: d.line, kind: "global", at: DATA_BASE + at, from: 0, to: 0 };
    this.globalVars.push(info);
    return { kind: "global", addr: DATA_BASE + at, type, info };
  }

  private constValue(e: Expr, t: Type): number {
    if (e.k === "num" && e.nil && !isPtr(t)) this.err(e.line, "nullptr is only for pointers");
    if (isPtr(t)) {
      if (e.k === "num" && e.v === 0) return 0;
      if (e.k === "str") return this.intern(e.s);
      this.err(e.line, "A global pointer can only start as 0, NULL or a string literal");
    }
    const v = constEval(e);
    if (v === null) this.err(e.line, "A global's initial value must be a constant, but this is not one");
    return isBool(t) ? +(v !== 0) : v;
  }

  /**
   * Flatten an initialiser into the scalars of the type, in address order. Everything the initialiser leaves out is
   * zero, as in C. `init` is null for those parts.
   */
  private leaves(type: Type, init: Init | null, d: DeclItem, off = 0, out: Leaf[] = []): Leaf[] {
    if (type.k === "array") {
      const el = type.of, sz = sizeOf(el);
      if (init && init.k === "expr") {
        const e = init.e;
        if (el.k !== "char" || e.k !== "str") this.err(d.line, `The array "${d.name}" needs an initialiser list like {1, 2, 3}`);
        if (e.s.length > type.n) this.err(d.line, `The string is too long for "${d.name}", which holds ${type.n} characters`);
        for (let i = 0; i < type.n; i++) out.push({ off: off + i, type: el, value: i < e.s.length ? e.s.charCodeAt(i) & 0xff : 0 });
        return out;
      }
      if (init && init.items.length > type.n) this.err(d.line, `Too many initialisers: the array "${d.name}" holds ${type.n}`);
      for (let i = 0; i < type.n; i++) this.leaves(el, init?.items[i] ?? null, d, off + i * sz, out);
    } else if (type.k === "struct") {
      if (init && init.k === "expr") this.err(init.e.line, `A ${typeName(type)} here needs its own braces, like {1, 2}`);
      if (init && type.cls?.private.size) this.err(d.line, `${typeName(type)} has private members, so it cannot be filled with braces`);
      if (init && init.items.length > type.fields.length) this.err(d.line, `Too many initialisers: ${typeName(type)} has ${type.fields.length} members`);
      type.fields.forEach((f, i) => this.leaves(f.type, init?.items[i] ?? null, d, off + f.offset, out));
    } else {
      if (init && init.k === "list") this.err(d.line, `"${d.name}" is not an array, so it cannot take a list in braces`);
      out.push({ off, type, value: init ? init.e : 0 });
    }
    return out;
  }

  private globalInit(d: DeclItem, type: Type): number[] {
    const bytes: number[] = new Array(sizeOf(type)).fill(0);
    if (!d.init) return bytes;
    for (const leaf of this.leaves(type, d.init, d)) {
      const v = typeof leaf.value === "number" ? leaf.value : this.constValue(leaf.value, leaf.type);
      for (let i = 0; i < sizeOf(leaf.type); i++) bytes[leaf.off + i] = (v >> (8 * i)) & 0xff;
    }
    return bytes;
  }

  // ---- functions
  private func(f: Func) {
    this.fn = f;
    this.cur = [];
    this.scopes = [];
    this.open = [];
    this.owned = [];
    this.fnVars = [];
    this.openScope();
    this.loops = [];
    this.frame = 8;
    this.retSlot = 0;
    if (f.ret.k === "struct") {
      this.complete(f.ret, f.line);
      this.frame += 4;
      this.retSlot = -this.frame;
    }
    f.params.forEach((p) => { if (p.type.k === "struct") this.complete(p.type, f.line); });
    const params = f.owner ? [{ name: "this", type: ptr(f.owner) }, ...f.params] : f.params;
    const slots = params.map((p) => this.declare(p.name, p.type, f.line, "param"));
    // Parameters are in scope once the prologue has stored them.
    this.fnVars.forEach((v) => this.label(v.from));
    const body = this.cur;
    if (f.role === "ctor") this.constructMembers(f.owner!, f.inits ?? [], f.line);
    this.stmt(f.body!);
    this.closeScope(f.endLine);
    if (f.name === "main") this.emit("li a0, 0", f.endLine);
    // Members go after the body of the destructor, however it was left. They are written before the frame is sized,
    // because destroying an array of them needs slots of its own.
    let members: AsmLine[] = [];
    if (f.role === "dtor") {
      this.cur = members = [];
      this.openScope();
      this.declareThisAgain(slots[0]);
      for (const m of [...f.owner!.fields].reverse()) this.destroy(() => this.addrField(m.offset, f.endLine), m.type, f.endLine);
      this.scopes.pop(); this.open.pop(); this.owned.pop();
      this.cur = body;
    }
    const n = (this.frame + 15) & ~15;
    const L = (t: string, line: number) => this.out.push({ text: t, line });
    this.out.push({ text: `${f.name}:` });
    L("addi sp, sp, -16", f.line);
    L("sw ra, 12(sp)", f.line);
    L("sw s0, 8(sp)", f.line);
    const frameAt = `.Lframe_${f.name}`, leaveAt = `.Lleave_${f.name}`;
    this.out.push({ text: `${frameAt}:` });
    L("addi s0, sp, 16", f.line);
    if (n - 16 > 2048) { L(`li t0, ${n - 16}`, f.line); L("sub sp, sp, t0", f.line); }
    else if (n > 16) L(`addi sp, sp, -${n - 16}`, f.line);
    // A struct result: a0 holds the address to write it to, so the parameters start at a1.
    const shift = this.retSlot ? 1 : 0;
    if (shift) this.storeInto(this.out, this.retSlot, "sw", "a0", f.line);
    slots.forEach((s, i) => {
      const reg = `a${i + shift}`;
      if (s.type.k === "struct") this.copyParam(s.type, reg, s.off, f.line);
      else this.storeInto(this.out, s.off, st(s.type), reg, f.line);
    });
    const bodyAt = `.Lbody_${f.name}`;
    this.out.push({ text: `${bodyAt}:` });
    this.out.push(...this.cur);
    this.out.push({ text: `.Lret_${f.name}:` });
    this.out.push(...members);
    for (const t of ["lw ra, -4(s0)", "lw t0, -8(s0)"]) L(t, f.endLine);
    this.out.push({ text: `${leaveAt}:` });
    for (const t of ["mv sp, s0", "mv s0, t0", "ret"]) L(t, f.endLine);
    this.funcVars.push({ name: f.name, frameAt, bodyAt, leaveAt, vars: this.fnVars });
  }

  private complete(t: StructType, line: number) {
    if (!t.size) this.err(line, `${typeName(t)} is not defined, so it cannot be passed or returned by value`);
    this.copyable(t, line);
  }
  private copyable(t: StructType, line: number) {
    if (t.size > 2048) this.err(line, `${typeName(t)} is too large to copy whole (${t.size} bytes, the limit is 2048). Pass a pointer, or copy its members.`);
  }
  /** A struct parameter arrives as an address. The function copies it into its own frame, so changes stay local. */
  private copyParam(t: StructType, from: string, off: number, line: number) {
    for (let i = 0; i < t.size; i += t.align) {
      this.out.push({ text: `${t.align === 1 ? "lb" : t.align === 2 ? "lh" : "lw"} t1, ${i}(${from})`, line });
      const store = t.align === 1 ? "sb" : t.align === 2 ? "sh" : "sw";
      if (fits(off + i)) this.out.push({ text: `${store} t1, ${off + i}(s0)`, line });
      else this.out.push({ text: `li t2, ${off + i}`, line }, { text: "add t2, s0, t2", line }, { text: `${store} t1, 0(t2)`, line });
    }
  }
  /** Room in this frame for the struct that one call returns. */
  private tempFor(e: Expr, t: StructType): number {
    let off = this.temps.get(e);
    if (off === undefined) {
      this.frame += (t.size + 3) & ~3;
      this.temps.set(e, (off = -this.frame));
    }
    return off;
  }

  private openScope() {
    this.scopes.push(new Map());
    this.open.push([]);
    this.owned.push([]);
  }
  private closeScope(line: number) {
    this.destroyFrom(this.scopes.length - 1, line);
    this.owned.pop();
    this.scopes.pop();
    const vars = this.open.pop()!;
    if (!vars.length) return;
    const end = this.fresh("scope");
    this.label(end);
    for (const v of vars) v.to = end;
  }
  /** Mark the point from which a declared variable is in scope and holds its initial value. */
  private visible(sym: Extract<Sym, { kind: "local" }>) {
    this.label(this.fnVars.find((v) => v.info === sym.info)!.from);
  }

  private declare(name: string, type: Type, line: number, kind: "param" | "local" = "local"): Extract<Sym, { kind: "local" }> {
    const scope = this.scopes[this.scopes.length - 1];
    if (scope.has(name)) this.err(line, `"${name}" is already declared in this scope`);
    const guard = type.k === "array" ? ARRAY_GUARD : 0;
    this.frame += guard + ((sizeOf(type) + 3) & ~3);
    const off = -this.frame;
    this.frame += guard;
    const info: VarInfo = { name, type, line, kind, at: off, from: 0, to: 0 };
    const pending: PendingVar = { info, from: this.fresh("var"), to: "" };
    this.fnVars.push(pending);
    this.open[this.open.length - 1].push(pending);
    const sym = { kind: "local" as const, off, type, info };
    scope.set(name, sym);
    return sym;
  }
  private lookup(name: string, line: number): Sym {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const s = this.scopes[i].get(name);
      if (s) return s;
    }
    const field = this.fn.owner?.fields.find((f) => f.name === name);
    if (field) return { kind: "field", off: field.offset, type: field.type };
    const g = this.globals.get(name);
    if (g) return g;
    return this.err(line, `"${name}" is not declared. Declare it with "int ${name};" before using it.`);
  }

  // ---- objects
  private declareThisAgain(sym: Extract<Sym, { kind: "local" }>) { this.scopes[this.scopes.length - 1].set("this", sym); }
  /** A frame slot of the compiler's own, for a value that must survive a call. */
  private slot(): number { this.frame += 4; return -this.frame; }
  private loadSlot(off: number, reg: string, line: number) {
    if (fits(off)) this.emit(`lw ${reg}, ${off}(s0)`, line);
    else { this.emit(`li t1, ${off}`, line); this.emit("add t1, s0, t1", line); this.emit(`lw ${reg}, 0(t1)`, line); }
  }
  private addrOff(off: number, line: number) {
    if (fits(off)) this.emit(`addi a0, s0, ${off}`, line);
    else { this.emit(`li a0, ${off}`, line); this.emit("add a0, s0, a0", line); }
  }
  /** a0 = the address of a member of `this`. */
  private addrField(off: number, line: number) {
    const self = this.lookup("this", line);
    if (self.kind !== "local") return;
    this.loadSlot(self.off, "a0", line);
    if (off && fits(off)) this.emit(`addi a0, a0, ${off}`, line);
    else if (off) { this.emit(`li t1, ${off}`, line); this.emit("add a0, a0, t1", line); }
  }
  private allowed(owner: StructType, name: string, line: number) {
    if (owner.cls?.private.has(name) && this.fn.owner !== owner) this.err(line, `"${name}" is private in ${typeName(owner)}`);
  }

  /** Call a function, with `self` leaving the object's address in a0 when it is a member function. */
  private invoke(name: string, b: { num: number } | null, sig: Sig, args: Expr[], e: Expr, self?: () => void): Type {
    const line = e.line;
    const params = self ? sig.params.slice(1) : sig.params;
    const shown = b ? name : name.replace(/^(\w+)::\1$/, "$1");
    if (args.length !== params.length) this.err(line, `"${shown}" takes ${params.length} argument${params.length === 1 ? "" : "s"}, but ${args.length} ${args.length === 1 ? "was" : "were"} given`);
    const result = sig.ret.k === "struct" ? sig.ret : null;
    if (result) this.complete(result, line);
    if (self) { self(); this.push(line); }
    args.forEach((a, i) => {
      const param = params[i];
      // A struct travels as its address, and the function called takes its own copy.
      if (param.k === "struct") this.structValue(param, a);
      else if (isRef(param)) this.bind(param.to, a);
      else this.convert(param, this.rvalue(a), a, "passed as");
      this.push(line);
    });
    const shift = result ? 1 : 0;
    for (let i = sig.params.length - 1; i >= 0; i--) this.pop(`a${i + shift}`, line);
    if (result) this.addrOff(this.tempFor(e, result), line);
    if (b) {
      this.emit(`li a7, ${b.num}`, line);
      this.emit("ecall", line);
    } else this.emit(`jal ra, ${name}`, line);
    return sig.ret;
  }

  /** Run `body` once for each of `count` objects laid side by side, with a0 holding each one's address. */
  private each(base: number, count: number, size: number, reverse: boolean, line: number, body: () => void) {
    const i = this.slot(), top = this.fresh("each"), end = this.fresh("endeach");
    if (reverse) this.loadSlot(count, "a0", line);
    else this.emit("li a0, 0", line);
    this.storeAt(i, "sw", "a0", line);
    this.label(top);
    this.loadSlot(i, "a0", line);
    if (reverse) {
      this.emit(`beqz a0, ${end}`, line);
      this.emit("addi a0, a0, -1", line);
      this.storeAt(i, "sw", "a0", line);
    } else {
      this.loadSlot(count, "t0", line);
      this.emit(`bge a0, t0, ${end}`, line);
    }
    this.emit(`li t0, ${size}`, line);
    this.emit("mul a0, a0, t0", line);
    this.loadSlot(base, "t0", line);
    this.emit("add a0, t0, a0", line);
    body();
    if (!reverse) {
      this.loadSlot(i, "a0", line);
      this.emit("addi a0, a0, 1", line);
      this.storeAt(i, "sw", "a0", line);
    }
    this.emit(`j ${top}`, line);
    this.label(end);
  }
  /** Call the default constructor, or the destructor, of every object in an array that starts where `addr` says. */
  private forArray(addr: () => void, type: Type, reverse: boolean, line: number, fn: string) {
    let t = type;
    while (t.k === "array") t = t.of;
    const base = this.slot(), count = this.slot();
    addr();
    this.storeAt(base, "sw", "a0", line);
    this.emit(`li a0, ${sizeOf(type) / sizeOf(t)}`, line);
    this.storeAt(count, "sw", "a0", line);
    this.each(base, count, sizeOf(t), reverse, line, () => this.emit(`jal ra, ${fn}`, line));
  }
  private ctorOf(t: StructType) { return `${t.cls!.name}::${t.cls!.name}`; }
  private dtorOf(t: StructType) { return `${t.cls!.name}::~${t.cls!.name}`; }

  /** Construct what lives where `addr` says: one object, or an array of them. */
  private construct(addr: () => void, type: Type, args: Expr[], e: Expr) {
    let t = type;
    while (t.k === "array") t = t.of;
    if (t.k !== "struct" || !t.cls?.ctor) {
      if (args.length) this.err(e.line, `${typeName(t)} has no constructor that takes arguments`);
      return;
    }
    const fn = this.ctorOf(t), sig = this.sigs.get(fn)!;
    this.allowed(t, t.cls.name, e.line);
    if (type.k !== "array") { this.invoke(fn, null, sig, args, e, addr); return; }
    if (args.length || sig.params.length > 1) this.err(e.line, `An array of ${typeName(t)} needs a constructor that takes nothing`);
    this.forArray(addr, type, false, e.line, fn);
  }
  private destroy(addr: () => void, type: Type, line: number) {
    let t = type;
    while (t.k === "array") t = t.of;
    if (t.k !== "struct" || !t.cls?.dtor) return;
    if (type.k === "array") this.forArray(addr, type, true, line, this.dtorOf(t));
    else { addr(); this.emit(`jal ra, ${this.dtorOf(t)}`, line); }
  }
  /** Destroy the objects of every scope from `depth` inwards, newest first. The scopes stay open. */
  private destroyFrom(depth: number, line: number) {
    for (let i = this.owned.length - 1; i >= depth; i--) {
      for (const o of [...this.owned[i]].reverse()) this.destroy(() => this.addrOff(o.off, line), o.type, line);
    }
  }
  private ownsFrom(depth: number) { return this.owned.slice(depth).some((s) => s.length > 0); }

  private constructMembers(owner: StructType, inits: MemberInit[], line: number) {
    for (const i of inits) {
      if (!owner.fields.some((f) => f.name === i.name)) this.err(i.line, `${typeName(owner)} has no member called "${i.name}"`);
      if (inits.filter((x) => x.name === i.name).length > 1) this.err(i.line, `"${i.name}" is initialised twice`);
    }
    for (const m of owner.fields) {
      const init = inits.find((i) => i.name === m.name);
      const at = init?.line ?? line;
      const e: Expr = { k: "num", v: 0, line: at };
      if (managed(m.type)) { this.construct(() => this.addrField(m.offset, at), m.type, init?.args ?? [], e); continue; }
      if (!init) continue;
      if (m.type.k === "array" || m.type.k === "struct" || init.args.length > 1) this.err(at, `"${m.name}" takes one plain value here`);
      const value = init.args[0];
      if (value) this.convert(m.type, this.rvalue(value), value, "used to initialise");
      else this.emit("li a0, 0", at);
      this.push(at);
      this.addrField(m.offset, at);
      this.pop("t0", at);
      this.emit(`${st(m.type)} t0, 0(a0)`, at);
    }
  }

  // ---- statements
  private storeInto(to: AsmLine[], off: number, store: string, reg: string, line: number) {
    if (fits(off)) to.push({ text: `${store} ${reg}, ${off}(s0)`, line });
    else to.push({ text: `li t1, ${off}`, line }, { text: "add t1, s0, t1", line }, { text: `${store} ${reg}, 0(t1)`, line });
  }
  private storeAt(off: number, store: string, reg: string, line: number) { this.storeInto(this.cur, off, store, reg, line); }

  private localDecl(it: DeclItem) {
    if (it.static) {
      // A static local lives in the data image, so it keeps its value between calls and starts as written once.
      const scope = this.scopes[this.scopes.length - 1];
      if (scope.has(it.name)) this.err(it.line, `"${it.name}" is already declared in this scope`);
      scope.set(it.name, this.place(it));
      return;
    }
    const type = this.resolveArray(it);
    const init = it.init;
    if (isRef(type)) {
      if (!init || init.k !== "expr") this.err(it.line, `The reference "${it.name}" must be bound to a variable when it is declared`);
      this.bind(type.to, init.e);
      const sym = this.declare(it.name, type, it.line);
      this.storeAt(sym.off, "sw", "a0", it.line);
      return this.visible(sym);
    }
    if (managed(type)) {
      if (init) this.err(it.line, `"${it.name}" has a constructor or destructor, so it is made with ${it.name} or ${it.name}(...), not with =`);
      const sym = this.declare(it.name, type, it.line);
      this.construct(() => this.addrOff(sym.off, it.line), type, it.args ?? [], { k: "num", v: 0, line: it.line });
      this.owned[this.owned.length - 1].push({ off: sym.off, type });
      return this.visible(sym);
    }
    if (type.k === "struct" && init?.k === "expr") {
      // `struct P b = a;` copies every byte.
      this.structValue(type, init.e);
      this.emit("mv t0, a0", it.line);
      const sym = this.declare(it.name, type, it.line);
      this.addrSym(sym, it.line);
      this.copy(type, it.line);
      return this.visible(sym);
    }
    if (type.k !== "array" && type.k !== "struct") {
      if (init) {
        if (init.k === "list") this.err(it.line, `"${it.name}" is not an array, so it cannot take a list in braces`);
        const t = this.rvalue(init.e);
        this.convert(type, t, init.e, "used to initialise");
        const sym = this.declare(it.name, type, it.line);
        this.storeAt(sym.off, st(type), "a0", it.line);
        this.visible(sym);
      } else this.visible(this.declare(it.name, type, it.line));
      return;
    }
    const sym = this.declare(it.name, type, it.line);
    if (!init) return this.visible(sym);
    for (const leaf of this.leaves(type, init, it)) {
      const v = leaf.value;
      if (v === 0) { this.storeAt(sym.off + leaf.off, st(leaf.type), "zero", it.line); continue; }
      if (typeof v === "number") this.emit(`li a0, ${v}`, it.line);
      else this.convert(leaf.type, this.rvalue(v), v, "used to initialise");
      this.storeAt(sym.off + leaf.off, st(leaf.type), "a0", it.line);
    }
    this.visible(sym);
  }

  /** Leave in a0 the address a reference will hold: that of an existing object of exactly this type. */
  private bind(to: Type, e: Expr) {
    if (!LVALUE_KINDS.has(e.k)) this.err(e.line, "A reference needs a variable to refer to, not a temporary value");
    this.needObject(e);
    const t = this.addr(e);
    if (!same(t, to)) this.err(e.line, `A ${typeName(to)}& cannot refer to ${typeName(t)}`);
  }

  /** Leave the address of a struct value in a0, checking that it is the same struct. */
  private structValue(want: StructType, e: Expr) {
    if (managed(want)) this.err(e.line, `${typeName(want)} has a constructor or destructor, so it cannot be copied. Use a reference or a pointer.`);
    const got = this.expr(e);
    if (got !== want) this.err(e.line, `${typeName(got)} cannot be copied into ${typeName(want)}`);
  }
  /** Copy a whole struct from the address in t0 to the address in a0. */
  private copy(t: StructType, line: number, bound?: VarInfo) {
    const unit = t.align;
    this.copyable(t, line);
    for (let off = 0; off < t.size; off += unit) {
      this.emit(`${unit === 1 ? "lb" : unit === 2 ? "lh" : "lw"} t1, ${off}(t0)`, line);
      this.emit(`${unit === 1 ? "sb" : unit === 2 ? "sh" : "sw"} t1, ${off}(a0)`, line, bound);
    }
  }

  private stmt(s: Stmt) {
    switch (s.k) {
      case "block":
        this.openScope();
        s.body.forEach((x) => this.stmt(x));
        this.closeScope(s.endLine);
        return;
      case "decl": s.items.forEach((it) => this.localDecl(it)); return;
      case "expr": this.expr(s.e); return;
      case "if": {
        const elseL = this.fresh("else"), endL = this.fresh("endif");
        this.rvalue(s.cond);
        this.emit(`beqz a0, ${elseL}`, s.line);
        this.stmt(s.then);
        if (s.els) {
          this.emit(`j ${endL}`, s.line);
          this.label(elseL);
          this.stmt(s.els);
          this.label(endL);
        } else this.label(elseL);
        return;
      }
      case "while": {
        const top = this.fresh("while"), end = this.fresh("endwhile");
        this.label(top);
        this.rvalue(s.cond);
        this.emit(`beqz a0, ${end}`, s.line);
        this.loops.push({ brk: end, cont: top, brkDepth: this.scopes.length, contDepth: this.scopes.length });
        this.stmt(s.body);
        this.loops.pop();
        this.emit(`j ${top}`, s.line);
        this.label(end);
        return;
      }
      case "for": {
        const top = this.fresh("for"), step = this.fresh("forstep"), end = this.fresh("endfor");
        this.openScope();
        if (s.init) this.stmt(s.init);
        this.label(top);
        if (s.cond) {
          this.rvalue(s.cond);
          this.emit(`beqz a0, ${end}`, s.line);
        }
        this.loops.push({ brk: end, cont: step, brkDepth: this.scopes.length, contDepth: this.scopes.length });
        this.stmt(s.body);
        this.loops.pop();
        this.label(step);
        if (s.step) this.expr(s.step);
        this.emit(`j ${top}`, s.line);
        this.label(end);
        this.closeScope(s.line);
        return;
      }
      case "return": {
        const ret = this.fn.ret;
        if (s.e && ret.k === "void") this.err(s.line, `"${this.fn.name}" is void, so it cannot return a value`);
        if (!s.e && ret.k !== "void") this.err(s.line, `"${this.fn.name}" returns ${typeName(ret)}, so "return" needs a value`);
        if (s.e && ret.k === "struct") {
          this.structValue(ret, s.e);
          this.emit("mv t0, a0", s.line);
          // a0 ends up holding the caller's address again, which is what the call evaluates to.
          this.emit(`lw a0, ${this.retSlot}(s0)`, s.line);
          this.copy(ret, s.line);
        } else if (s.e) {
          this.convert(ret, this.rvalue(s.e), s.e, "returned as");
          if (narrow(ret)) this.trunc("a0", ret, s.line);
        }
        if (this.ownsFrom(0)) {
          // The value is worked out first, then kept safe while the destructors run.
          const keep = this.slot();
          this.storeAt(keep, "sw", "a0", s.line);
          this.destroyFrom(0, s.line);
          this.loadSlot(keep, "a0", s.line);
        }
        this.emit(`j .Lret_${this.fn.name}`, s.line);
        return;
      }
      case "break": case "continue": {
        const l = this.loops[this.loops.length - 1];
        const to = l && (s.k === "break" ? l.brk : l.cont);
        if (!to) this.err(s.line, s.k === "break" ? '"break" can only be used inside a loop or a switch' : '"continue" can only be used inside a loop');
        this.destroyFrom(s.k === "break" ? l.brkDepth : l.contDepth, s.line);
        this.emit(`j ${to}`, s.line);
        return;
      }
      case "do": {
        const top = this.fresh("do"), cond = this.fresh("docond"), end = this.fresh("enddo");
        this.label(top);
        this.loops.push({ brk: end, cont: cond, brkDepth: this.scopes.length, contDepth: this.scopes.length });
        this.stmt(s.body);
        this.loops.pop();
        this.label(cond);
        this.rvalue(s.cond);
        this.emit(`beqz a0, ${end}`, s.cond.line);
        this.emit(`j ${top}`, s.cond.line);
        this.label(end);
        return;
      }
      case "case": return;
      case "switch": {
        const t = this.rvalue(s.e);
        if (!isInteger(t)) this.err(s.e.line, `A switch needs an integer, not ${typeName(t)}`);
        const end = this.fresh("endswitch");
        const marks = s.body.flatMap((x) => (x.k === "case" ? [{ v: x.value, line: x.line, label: this.fresh(x.value === null ? "default" : "case") }] : []));
        const seen = new Set<number | null>();
        for (const m of marks) {
          if (seen.has(m.v)) this.err(m.line, m.v === null ? "This switch has two default labels" : `This switch has case ${m.v} twice`);
          seen.add(m.v);
        }
        for (const m of marks) {
          if (m.v === null) continue;
          const skip = this.fresh("next");
          this.emit(`li t0, ${m.v}`, m.line);
          this.emit(`bne a0, t0, ${skip}`, m.line);
          this.emit(`j ${m.label}`, m.line);
          this.label(skip);
        }
        this.emit(`j ${marks.find((m) => m.v === null)?.label ?? end}`, s.line);
        const outer = this.loops[this.loops.length - 1];
        this.loops.push({ brk: end, cont: outer?.cont ?? null, brkDepth: this.scopes.length, contDepth: outer?.contDepth ?? 0 });
        this.openScope();
        let at = 0;
        for (const x of s.body) {
          if (x.k === "case") this.label(marks[at++].label);
          else this.stmt(x);
        }
        this.closeScope(s.line);
        this.loops.pop();
        this.label(end);
        return;
      }
    }
  }

  // ---- expressions
  private push(line: number) { this.emit("addi sp, sp, -4", line); this.emit("sw a0, 0(sp)", line); }
  private pop(reg: string, line: number) { this.emit(`lw ${reg}, 0(sp)`, line); this.emit("addi sp, sp, 4", line); }
  /** Cut a register to a `char` or `short`, then sign or zero extend it back to 32 bits. */
  private trunc(reg: string, t: Type, line: number) {
    const u = isInteger(t) && t.unsigned;
    if (t.k === "char" && u) return this.emit(`andi ${reg}, ${reg}, 255`, line);
    const by = t.k === "char" ? 24 : 16;
    this.emit(`slli ${reg}, ${reg}, ${by}`, line);
    this.emit(`${u ? "srli" : "srai"} ${reg}, ${reg}, ${by}`, line);
  }
  private load(t: Type, line: number, bound?: VarInfo) { this.emit(`${ld(t)} a0, 0(a0)`, line, bound); }
  /** The declared array that `e` indexes directly, so its loads and stores can be checked against its exact size. */
  private boundOf(e: Expr): VarInfo | undefined {
    // `a[i].x` stays inside `a` too.
    if (e.k === "member") return e.arrow ? undefined : this.boundOf(e.base);
    // `a[i][j]` is checked against all of `a`, not row by row.
    let depth = 0, b: Expr = e;
    while (b.k === "index") { depth++; b = b.base; }
    if (!depth || b.k !== "var") return undefined;
    const s = this.lookup(b.name, b.line);
    let t = s.type;
    for (let i = 0; i < depth; i++) {
      if (t.k !== "array") return undefined;
      t = t.of;
    }
    return s.kind === "field" ? undefined : s.info;
  }

  private elemSize(t: Extract<Type, { k: "ptr" }>, line: number): number {
    if (t.to.k === "void") this.err(line, "Arithmetic on a void * is not allowed. Cast it to char * first.");
    if (incomplete(t.to)) this.err(line, `${typeName(t.to)} is not defined, so its size is not known`);
    return sizeOf(t.to);
  }
  /** Multiply an integer register by the size of what the pointer points to. */
  private scale(reg: string, t: Extract<Type, { k: "ptr" }>, line: number) {
    const sz = this.elemSize(t, line);
    if (sz === 4) this.emit(`slli ${reg}, ${reg}, 2`, line);
    else if (sz !== 1) { this.emit(`li t1, ${sz}`, line); this.emit(`mul ${reg}, ${reg}, t1`, line); }
  }

  /** Check that a value of type `from` can go where `to` is expected, like gcc does for the conversions that matter. */
  private convert(to: Type, from: Type, e: Expr, what: string) {
    if (from.k === "void") this.err(e.line, "A void value cannot be used here");
    if (from.k === "struct" || to.k === "struct") this.err(e.line, `${typeName(from)} cannot be ${what} ${typeName(to)}`);
    if (isInteger(to)) {
      if (isPtr(from)) this.err(e.line, `${typeName(from)} cannot be ${what} ${typeName(to)}. Use a cast if you mean it.`);
      // The value is in a0. Anything that is not zero is stored in a bool as 1.
      if (isBool(to)) this.emit("snez a0, a0", e.line);
      return;
    }
    if (isPtr(to)) {
      if (e.k === "num" && e.v === 0) return;
      if (!isPtr(from)) this.err(e.line, `${typeName(from)} cannot be ${what} ${typeName(to)}. Use a cast if you mean it.`);
      if (this.unit.cpp && from.to.k === "void" && to.to.k !== "void") this.err(e.line, `C++ does not turn void* into ${typeName(to)} by itself. Use new, or a cast.`);
      if (to.to.k === "void" || from.to.k === "void" || same(to.to, from.to)) return;
      this.err(e.line, `${typeName(from)} cannot be ${what} ${typeName(to)}: they point to different types. Use a cast if you mean it.`);
    }
  }

  /** Evaluate for a value. Arrays become the address of their first element. */
  private rvalue(e: Expr): Type {
    const t = this.expr(e);
    if (t.k === "void") this.err(e.line, "A void value cannot be used here");
    if (t.k === "struct") this.err(e.line, `A whole ${typeName(t)} cannot be used here. Use one of its members, or its address with &.`);
    return t;
  }

  /** The local variable behind `e` if it can be reached with a single s0-relative load or store. */
  private directLocal(e: Expr): Extract<Sym, { kind: "local" }> | null {
    if (e.k !== "var") return null;
    const s = this.lookup(e.name, e.line);
    return s.kind === "local" && s.type.k !== "array" && s.type.k !== "struct" && !isRef(s.type) && fits(s.off) ? s : null;
  }

  private addrSym(s: Sym, line: number) {
    if (s.kind === "field") return this.addrField(s.off, line);
    if (s.kind === "global") this.emit(`li a0, ${s.addr}`, line);
    else if (fits(s.off)) this.emit(`addi a0, s0, ${s.off}`, line);
    else { this.emit(`li a0, ${s.off}`, line); this.emit("add a0, s0, a0", line); }
  }

  /** Leave the address of an lvalue in a0 and return the type of the object there. */
  private addr(e: Expr): Type {
    switch (e.k) {
      case "var": {
        const s = this.lookup(e.name, e.line);
        this.addrSym(s, e.line);
        // A reference's slot holds the address of the object it stands for.
        if (isRef(s.type)) { this.load(s.type, e.line); return s.type.to; }
        return s.type;
      }
      case "deref": {
        const t = this.rvalue(e.e);
        if (!isPtr(t)) this.err(e.line, `Cannot dereference ${typeName(t)}: only a pointer can be dereferenced with *`);
        if (t.to.k === "void") this.err(e.line, "Cannot dereference a void *. Cast it to a typed pointer first.");
        return t.to;
      }
      case "index": {
        const bt = this.rvalue(e.base);
        if (!isPtr(bt)) this.err(e.line, `Only an array or a pointer can be indexed with [ ], not ${typeName(bt)}`);
        this.push(e.line);
        const it = this.rvalue(e.idx);
        if (!isInteger(it)) this.err(e.line, "An array index must be an integer");
        this.scale("a0", bt, e.line);
        this.pop("t0", e.line);
        this.emit("add a0, t0, a0", e.line);
        if (bt.to.k === "void") this.err(e.line, "Cannot index a void *. Cast it to a typed pointer first.");
        return bt.to;
      }
      case "member": {
        let t: Type;
        if (e.arrow && e.base.k === "deref") {
          const p = this.expr(e.base.e);
          if (!isPtr(p) || p.to.k !== "struct") this.err(e.line, `-> needs a pointer to a struct, not ${typeName(p)}`);
          t = p.to;
        } else {
          // A call, assignment or ?: that gives a struct leaves its address, so its members can be read.
          t = LVALUE_KINDS.has(e.base.k) ? this.addr(e.base) : this.expr(e.base);
          if (t.k !== "struct") this.err(e.line, `. needs a struct, not ${typeName(t)}${isPtr(t) && t.to.k === "struct" ? ". Use -> on a pointer." : ""}`);
        }
        if (t.k !== "struct" || !t.size) this.err(e.line, `${typeName(t)} is not defined, so it has no members to use`);
        const field = t.fields.find((f) => f.name === e.name);
        if (!field) this.err(e.line, `${typeName(t)} has no member called "${e.name}"`);
        this.allowed(t, e.name, e.line);
        if (field.offset && fits(field.offset)) this.emit(`addi a0, a0, ${field.offset}`, e.line);
        else if (field.offset) { this.emit(`li t1, ${field.offset}`, e.line); this.emit("add a0, a0, t1", e.line); }
        return field.type;
      }
      default: return this.err(e.line, "That is not something with an address. Use a variable, *p or a[i].");
    }
  }

  private needObject(e: Expr) {
    if (e.k === "member" && !isObject(e)) this.err(e.line, "This struct is a temporary copy, so its members cannot be changed or pointed at. Store it in a variable first.");
  }

  /** Emit `a0 = x op y` where x and y are registers. */
  private arith(op: string, x: string, y: string, line: number, unsigned = false) {
    if (unsigned && (op === "/" || op === "%" || op === ">>")) return this.emit(`${op === "/" ? "divu" : op === "%" ? "remu" : "srl"} a0, ${x}, ${y}`, line);
    if (Object.hasOwn(ARITH, op)) return this.emit(`${ARITH[op]} a0, ${x}, ${y}`, line);
    const lt = unsigned ? "sltu" : "slt";
    switch (op) {
      case "<": return this.emit(`${lt} a0, ${x}, ${y}`, line);
      case ">": return this.emit(`${lt} a0, ${y}, ${x}`, line);
      case "<=": this.emit(`${lt} a0, ${y}, ${x}`, line); return this.emit("xori a0, a0, 1", line);
      case ">=": this.emit(`${lt} a0, ${x}, ${y}`, line); return this.emit("xori a0, a0, 1", line);
      case "==": this.emit(`sub a0, ${x}, ${y}`, line); return this.emit("seqz a0, a0", line);
      case "!=": this.emit(`sub a0, ${x}, ${y}`, line); return this.emit("snez a0, a0", line);
    }
    return this.err(line, `Operator "${op}" is not supported`);
  }

  /** `a0 = t0 op a0` with C's rules for pointers. Returns the type of the result. */
  private binop(op: string, lt: Type, rt: Type, line: number): Type {
    if (op === "+") {
      if (isPtr(lt) && isPtr(rt)) this.err(line, "Two pointers cannot be added");
      if (isPtr(lt)) { this.scale("a0", lt, line); this.arith("+", "t0", "a0", line); return lt; }
      if (isPtr(rt)) { this.scale("t0", rt, line); this.arith("+", "t0", "a0", line); return rt; }
    } else if (op === "-") {
      if (isPtr(lt) && isPtr(rt)) {
        if (!same(lt.to, rt.to)) this.err(line, `Cannot subtract ${typeName(rt)} from ${typeName(lt)}: they point to different types`);
        const sz = this.elemSize(lt, line);
        this.arith("-", "t0", "a0", line);
        if (sz & (sz - 1)) { this.emit(`li t1, ${sz}`, line); this.emit("div a0, a0, t1", line); }
        else if (sz > 1) this.emit(`srai a0, a0, ${Math.log2(sz)}`, line);
        return INT;
      }
      if (isPtr(lt)) { this.scale("a0", lt, line); this.arith("-", "t0", "a0", line); return lt; }
      if (isPtr(rt)) this.err(line, "A pointer cannot be subtracted from an integer");
    } else if (CMP.has(op)) {
      this.arith(op, "t0", "a0", line, isPtr(lt) || isPtr(rt) || staysUnsigned(lt) || staysUnsigned(rt));
      return INT;
    } else if (isPtr(lt) || isPtr(rt)) this.err(line, `The operator ${op} cannot be used on a pointer`);
    // A shift takes its type from the left side only; every other operator is unsigned if either side is.
    const unsigned = staysUnsigned(lt) || (op !== "<<" && op !== ">>" && staysUnsigned(rt));
    this.arith(op, "t0", "a0", line, unsigned);
    return unsigned ? UINT : INT;
  }

  /** The type of `c ? a : b`, from the types of its two arms. */
  private joinArms(a: Type, b: Type, e: Extract<Expr, { k: "cond" }>): Type {
    if (isInteger(a) && isInteger(b)) return staysUnsigned(a) || staysUnsigned(b) ? UINT : INT;
    if (a.k === "void" && b.k === "void") return VOID;
    if (a.k === "struct" && a === b) return a;
    const zero = (x: Expr) => x.k === "num" && x.v === 0;
    if (isPtr(a) && isPtr(b)) {
      if (same(a.to, b.to) || b.to.k === "void") return a;
      if (a.to.k === "void") return b;
    }
    if (isPtr(a) && zero(e.b)) return a;
    if (isPtr(b) && zero(e.a)) return b;
    return this.err(e.line, `The two sides of ? : must have the same type, but they are ${typeName(a)} and ${typeName(b)}`);
  }

  /** Evaluate an expression. The result is left in a0 and its type is returned. */
  private expr(e: Expr): Type {
    switch (e.k) {
      case "num": this.emit(`li a0, ${e.v}`, e.line); return e.nil ? ptr(VOID) : e.bool ? BOOL : e.unsigned ? UINT : INT;
      case "str": this.emit(`li a0, ${this.intern(e.s)}`, e.line); return ptr(CHAR);
      case "var": {
        const s = this.lookup(e.name, e.line);
        if (isRef(s.type)) {
          const t = this.addr(e);
          if (t.k !== "struct") this.load(t, e.line);
          return t;
        }
        if (s.type.k === "array") { this.addrSym(s, e.line); return ptr(s.type.of); }
        if (s.type.k === "struct") { this.addrSym(s, e.line); return s.type; }
        if (s.kind === "local" && fits(s.off)) this.emit(`${ld(s.type)} a0, ${s.off}(s0)`, e.line);
        else { this.addrSym(s, e.line); this.load(s.type, e.line); }
        return s.type;
      }
      case "deref": case "index": case "member": {
        const t = this.addr(e);
        // An array becomes its address, and a struct is handled by its address.
        if (t.k === "array") return ptr(t.of);
        if (t.k !== "struct") this.load(t, e.line, this.boundOf(e));
        return t;
      }
      case "addr": {
        this.needObject(e.e);
        const t = this.addr(e.e);
        return ptr(t);
      }
      case "unary": {
        const t = this.rvalue(e.e);
        if (e.op !== "!" && isPtr(t)) this.err(e.line, `The operator ${e.op} cannot be used on a pointer`);
        this.emit(e.op === "-" ? "neg a0, a0" : e.op === "!" ? "seqz a0, a0" : "not a0, a0", e.line);
        return e.op !== "!" && staysUnsigned(t) ? UINT : INT;
      }
      case "bin": {
        const lt = this.rvalue(e.l);
        this.push(e.line);
        const rt = this.rvalue(e.r);
        this.pop("t0", e.line);
        return this.binop(e.op, lt, rt, e.line);
      }
      case "cond": {
        const ta = this.scratch(() => this.expr(e.a)), tb = this.scratch(() => this.expr(e.b));
        const type = this.joinArms(ta, tb, e);
        const elseL = this.fresh("else"), endL = this.fresh("endcond");
        this.rvalue(e.cond);
        this.emit(`beqz a0, ${elseL}`, e.line);
        this.expr(e.a);
        this.emit(`j ${endL}`, e.line);
        this.label(elseL);
        this.expr(e.b);
        this.label(endL);
        return type;
      }
      case "logic": {
        const short = this.fresh(e.op === "&&" ? "false" : "true"), end = this.fresh("endlogic");
        this.rvalue(e.l);
        this.emit(`${e.op === "&&" ? "beqz" : "bnez"} a0, ${short}`, e.line);
        this.rvalue(e.r);
        this.emit("snez a0, a0", e.line);
        this.emit(`j ${end}`, e.line);
        this.label(short);
        this.emit(`li a0, ${e.op === "&&" ? 0 : 1}`, e.line);
        this.label(end);
        return INT;
      }
      case "assign": {
        this.needObject(e.target);
        const tt = this.scratch(() => this.addr(e.target));
        if (tt.k === "array") this.err(e.line, "Cannot assign to a whole array. Copy it element by element.");
        const bound = this.boundOf(e.target);
        if (tt.k === "struct") {
          if (e.op !== "=") this.err(e.line, `The operator ${e.op} cannot be used on a struct`);
          this.structValue(tt, e.e);
          this.push(e.line);
          this.addr(e.target);
          this.pop("t0", e.line);
          this.copy(tt, e.line, bound);
          return tt;
        }
        if (e.op === "=") {
          this.convert(tt, this.rvalue(e.e), e.e, "assigned to");
          const direct = this.directLocal(e.target);
          if (direct) this.emit(`${st(tt)} a0, ${direct.off}(s0)`, e.line);
          else {
            this.push(e.line);
            this.addr(e.target);
            this.pop("t0", e.line);
            this.emit(`${st(tt)} t0, 0(a0)`, e.line, bound);
            this.emit("mv a0, t0", e.line);
          }
        } else {
          this.addr(e.target);
          this.push(e.line);
          this.load(tt, e.line, bound);
          this.push(e.line);
          const rt = this.rvalue(e.e);
          this.pop("t0", e.line);
          this.convert(tt, this.binop(e.op.slice(0, -1), tt, rt, e.line), e.e, "assigned to");
          this.pop("t1", e.line);
          this.emit(`${st(tt)} a0, 0(t1)`, e.line, bound);
        }
        if (narrow(tt)) this.trunc("a0", tt, e.line);
        return tt;
      }
      case "incdec": {
        this.needObject(e.target);
        const tt = this.scratch(() => this.addr(e.target));
        if (isBool(tt)) this.err(e.line, `${e.op} cannot be used on a bool`);
        if (!isInteger(tt) && !isPtr(tt)) this.err(e.line, `${e.op} needs a number or a pointer, not ${typeName(tt)}`);
        const d = (e.op === "++" ? 1 : -1) * (isPtr(tt) ? this.elemSize(tt, e.line) : 1);
        const direct = this.directLocal(e.target);
        const bound = this.boundOf(e.target);
        let where: string;
        if (direct) { this.emit(`${ld(tt)} a0, ${direct.off}(s0)`, e.line); where = `${direct.off}(s0)`; }
        else {
          this.addr(e.target);
          this.emit("mv t1, a0", e.line);
          this.emit(`${ld(tt)} a0, 0(t1)`, e.line, bound);
          where = "0(t1)";
        }
        const dst = e.prefix ? "a0" : "t0";
        this.emit(`addi ${dst}, a0, ${d}`, e.line);
        if (narrow(tt)) this.trunc(dst, tt, e.line);
        this.emit(`${st(tt)} ${dst}, ${where}`, e.line, bound);
        return tt;
      }
      case "cast": {
        if (e.to.k === "array") this.err(e.line, `A value cannot be cast to the array type ${typeName(e.to)}`);
        if (e.to.k === "struct") this.err(e.line, `A value cannot be cast to ${typeName(e.to)}. Cast a pointer instead.`);
        this.rvalue(e.e);
        if (isBool(e.to)) this.emit("snez a0, a0", e.line);
        else if (narrow(e.to)) this.trunc("a0", e.to, e.line);
        return e.to;
      }
      case "sizeofT": this.emit(`li a0, ${sizeOf(e.t)}`, e.line); return UINT;
      case "sizeofE": {
        const inner = e.e;
        const t = inner.k === "str" ? array(CHAR, inner.s.length + 1)
          : this.scratch(() => (LVALUE_KINDS.has(inner.k) ? this.addr(inner) : this.expr(inner)));
        if (incomplete(t)) this.err(e.line, `The size of ${typeName(t)} is not known: it is not defined yet`);
        this.emit(`li a0, ${sizeOf(t)}`, e.line);
        return UINT;
      }
      case "new": {
        const built = managed(e.t);
        const count = e.count ? this.slot() : 0;
        if (e.count) {
          const n = this.rvalue(e.count);
          if (!isInteger(n)) this.err(e.line, "The number of elements after new must be an integer");
          if (built) this.storeAt(count, "sw", "a0", e.line);
        } else this.emit("li a0, 1", e.line);
        this.emit(`li a1, ${sizeOf(e.t)}`, e.line);
        this.emit(`li a2, ${e.zero ? 1 : 0}`, e.line);
        this.emit(`li a3, ${e.count ? 1 : 0}`, e.line);
        this.emit(`li a7, ${SYS.new}`, e.line);
        this.emit("ecall", e.line);
        if (built && e.t.k === "struct") {
          if (!e.count) {
            this.push(e.line);
            this.construct(() => this.emit("lw a0, 0(sp)", e.line), e.t, e.args, e);
            this.pop("a0", e.line);
          } else if (e.t.cls!.ctor) {
            const fn = this.ctorOf(e.t), base = this.slot();
            if (this.sigs.get(fn)!.params.length > 1) this.err(e.line, `An array of ${typeName(e.t)} needs a constructor that takes nothing`);
            this.allowed(e.t, e.t.cls!.name, e.line);
            this.storeAt(base, "sw", "a0", e.line);
            this.each(base, count, sizeOf(e.t), false, e.line, () => this.emit(`jal ra, ${fn}`, e.line));
            this.loadSlot(base, "a0", e.line);
          }
        } else if (e.init) {
          this.push(e.line);
          if (e.t.k === "struct") {
            this.structValue(e.t, e.init);
            this.emit("mv t0, a0", e.line);
            this.pop("a0", e.line);
            this.copy(e.t, e.line);
          } else {
            this.convert(e.t, this.rvalue(e.init), e.init, "used to initialise");
            this.pop("t0", e.line);
            this.emit(`${st(e.t)} a0, 0(t0)`, e.line);
            this.emit("mv a0, t0", e.line);
          }
        }
        return ptr(e.t);
      }
      case "delete": {
        const t = this.rvalue(e.e);
        const nil = e.e.k === "num" && !!e.e.nil;
        if (!isPtr(t)) this.err(e.line, `delete needs a pointer, not ${typeName(t)}`);
        if (t.to.k === "void" && !nil) this.err(e.line, "A void* cannot be deleted. Cast it to the type that was made with new.");
        const to = t.to;
        if (to.k === "struct" && to.cls?.dtor) {
          this.allowed(to, `~${to.cls.name}`, e.line);
          const p = this.slot(), skip = this.fresh("nodtor"), fn = this.dtorOf(to);
          this.storeAt(p, "sw", "a0", e.line);
          // Nothing is destroyed unless this is a live block. The release below reports what is wrong with it.
          this.emit(`li a7, ${SYS.liveSize}`, e.line);
          this.emit("ecall", e.line);
          if (e.array) {
            const count = this.slot();
            this.emit(`li t0, ${sizeOf(to)}`, e.line);
            this.emit("div a0, a0, t0", e.line);
            this.storeAt(count, "sw", "a0", e.line);
            this.each(p, count, sizeOf(to), true, e.line, () => this.emit(`jal ra, ${fn}`, e.line));
          } else {
            this.emit(`beqz a0, ${skip}`, e.line);
            this.loadSlot(p, "a0", e.line);
            this.emit(`jal ra, ${fn}`, e.line);
            this.label(skip);
          }
          this.loadSlot(p, "a0", e.line);
        }
        this.emit(`li a1, ${e.array ? 1 : 0}`, e.line);
        this.emit(`li a7, ${SYS.delete}`, e.line);
        this.emit("ecall", e.line);
        return VOID;
      }
      case "mcall": {
        const obj = e.obj;
        const type = this.scratch(() => (LVALUE_KINDS.has(obj.k) ? this.addr(obj) : this.expr(obj)));
        if (type.k !== "struct") this.err(e.line, `. needs an object, not ${typeName(type)}${isPtr(type) ? ". Use -> on a pointer." : ""}`);
        if (!type.cls?.methods.has(e.name)) this.err(e.line, `${typeName(type)} has no member function called "${e.name}"`);
        this.allowed(type, e.name, e.line);
        const fn = `${type.cls.name}::${e.name}`;
        return this.invoke(fn, null, this.sigs.get(fn)!, e.args, e, () => { if (LVALUE_KINDS.has(obj.k)) this.addr(obj); else this.expr(obj); });
      }
      case "call": {
        const owner = this.fn.owner;
        // Inside a class, a plain name means the member function first, as in C++.
        if (owner?.cls?.methods.has(e.name)) return this.expr({ k: "mcall", obj: { k: "deref", e: { k: "var", name: "this", line: e.line }, line: e.line }, name: e.name, args: e.args, line: e.line });
        if ((e.name === "printf" || e.name === "puts") && !this.sigs.has(e.name)) return this.print(e);
        const b = Object.hasOwn(BUILTINS, e.name) ? BUILTINS[e.name] : null;
        const sig: Sig | undefined = b ?? this.sigs.get(e.name);
        if (!sig) this.err(e.line, `Function "${e.name}" is not defined`);
        return this.invoke(e.name, b, sig, e.args, e);
      }
    }
  }

  /** printf and puts, rewritten at compile time into the simpler built-ins. The format must be written in the call. */
  private print(e: Extract<Expr, { k: "call" }>): Type {
    const line = e.line;
    const call = (name: string, a: Expr) => { this.expr({ k: "call", name, args: [a], line }); };
    const text = (s: string) => { if (s) call("print_str", { k: "str", s, line }); };
    const [format, ...args] = e.args;
    if (e.name === "puts") {
      if (!format || args.length) this.err(line, `"puts" takes 1 argument`);
      call("print_str", format);
      call("putchar", { k: "num", v: 10, line });
      return VOID;
    }
    if (!format || format.k !== "str") this.err(line, `"printf" needs its format written as a string, for example printf("%d", x)`);
    const to: Record<string, string> = { d: "print_int", i: "print_int", u: "print_uint", c: "putchar", s: "print_str" };
    let plain = "", used = 0;
    for (let i = 0; i < format.s.length; i++) {
      if (format.s[i] !== "%") { plain += format.s[i]; continue; }
      const spec = format.s[++i] ?? "";
      if (spec === "%") { plain += "%"; continue; }
      if (!Object.hasOwn(to, spec)) this.err(line, `"printf" here supports %d, %i, %u, %c, %s and %%, not "%${spec}"`);
      if (used >= args.length) this.err(line, `"printf" has more % places than values`);
      text(plain); plain = "";
      call(to[spec], args[used++]);
    }
    text(plain);
    if (used < args.length) this.err(line, `"printf" has more values than % places`);
    return VOID;
  }
}
