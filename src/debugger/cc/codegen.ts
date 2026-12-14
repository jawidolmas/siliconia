import type { AsmLine } from "../asm";
import { CompileError } from "./lexer";
import type { Expr, Func, Stmt } from "./parser";

/** Built-in functions and the environment call each one makes. */
export const BUILTINS: Record<string, number> = { print_int: 1, putchar: 2, exit: 93 };

const ARITH: Record<string, string> = { "+": "add", "-": "sub", "*": "mul", "/": "div", "%": "rem", "&": "and", "|": "or", "^": "xor", "<<": "sll", ">>": "sra" };
const frameSize = (locals: number) => (8 + 4 * locals + 15) & ~15;

interface Slot { off: number }
interface Loop { brk: string; cont: string }

/**
 * Straightforward, unoptimised code, in the style of `gcc -O0`: every variable lives in a stack slot,
 * every expression result goes through a0, and temporaries are pushed on the stack. That is deliberate:
 * a student can read the stack frame, and every instruction carries the C line that produced it.
 */
export class CodeGen {
  private out: AsmLine[] = [];
  private cur: AsmLine[] = [];
  private labelN = 0;
  private sigs = new Map<string, number>();
  private scopes: Map<string, Slot>[] = [];
  private loops: Loop[] = [];
  private locals = 0;
  private fn!: Func;

  constructor(private funcs: Func[]) {}

  private err(line: number, msg: string): never { throw new CompileError(line, 1, msg); }
  private emit(text: string, line: number) { this.cur.push({ text, line }); }
  private label(name: string) { this.cur.push({ text: `${name}:` }); }
  private fresh(tag: string) { return `.L${++this.labelN}_${tag}`; }

  generate(): AsmLine[] {
    for (const f of this.funcs) {
      if (Object.hasOwn(BUILTINS, f.name)) this.err(f.line, `"${f.name}" is a built-in function and cannot be redefined`);
      if (this.sigs.has(f.name)) this.err(f.line, `Function "${f.name}" is defined twice`);
      this.sigs.set(f.name, f.params.length);
    }
    const main = this.funcs.find((f) => f.name === "main");
    if (!main) this.err(1, 'The program has no "main" function');
    if (main.params.length) this.err(main.line, '"main" takes no parameters in this compiler');
    this.out.push({ text: "_start:" }, { text: "jal ra, main" }, { text: `li a7, ${BUILTINS.exit}` }, { text: "ecall" });
    for (const f of this.funcs) this.func(f);
    return this.out;
  }

  private func(f: Func) {
    this.fn = f;
    this.cur = [];
    this.scopes = [new Map()];
    this.loops = [];
    this.locals = 0;
    f.params.forEach((p) => this.declare(p, f.line));
    this.stmt(f.body);
    if (f.name === "main") this.emit("li a0, 0", f.endLine);
    const n = frameSize(this.locals);
    if (n > 2040) this.err(f.line, `"${f.name}" has too many local variables for one stack frame`);
    const L = (...t: string[]) => t.forEach((x) => this.out.push({ text: x, line: f.line }));
    this.out.push({ text: `${f.name}:` });
    L(`addi sp, sp, -${n}`, `sw ra, ${n - 4}(sp)`, `sw s0, ${n - 8}(sp)`, `addi s0, sp, ${n}`);
    f.params.forEach((_, i) => this.out.push({ text: `sw a${i}, ${-(12 + 4 * i)}(s0)`, line: f.line }));
    this.out.push(...this.cur);
    this.out.push({ text: `.Lret_${f.name}:` });
    for (const t of [`lw ra, ${n - 4}(sp)`, `lw s0, ${n - 8}(sp)`, `addi sp, sp, ${n}`, "ret"]) this.out.push({ text: t, line: f.endLine });
  }

  private declare(name: string, line: number): Slot {
    const scope = this.scopes[this.scopes.length - 1];
    if (scope.has(name)) this.err(line, `"${name}" is already declared in this scope`);
    const slot = { off: -(12 + 4 * this.locals++) };
    scope.set(name, slot);
    return slot;
  }
  private lookup(name: string, line: number): Slot {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const s = this.scopes[i].get(name);
      if (s) return s;
    }
    return this.err(line, `"${name}" is not declared. Declare it with "int ${name};" before using it.`);
  }

  private stmt(s: Stmt) {
    switch (s.k) {
      case "block":
        this.scopes.push(new Map());
        s.body.forEach((x) => this.stmt(x));
        this.scopes.pop();
        return;
      case "decl":
        for (const it of s.items) {
          if (it.init) this.expr(it.init);
          const slot = this.declare(it.name, it.line);
          if (it.init) this.emit(`sw a0, ${slot.off}(s0)`, it.line);
        }
        return;
      case "expr": this.expr(s.e); return;
      case "if": {
        const elseL = this.fresh("else"), endL = this.fresh("endif");
        this.expr(s.cond);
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
        this.expr(s.cond);
        this.emit(`beqz a0, ${end}`, s.line);
        this.loops.push({ brk: end, cont: top });
        this.stmt(s.body);
        this.loops.pop();
        this.emit(`j ${top}`, s.line);
        this.label(end);
        return;
      }
      case "for": {
        const top = this.fresh("for"), step = this.fresh("forstep"), end = this.fresh("endfor");
        this.scopes.push(new Map());
        if (s.init) this.stmt(s.init);
        this.label(top);
        if (s.cond) {
          this.expr(s.cond);
          this.emit(`beqz a0, ${end}`, s.line);
        }
        this.loops.push({ brk: end, cont: step });
        this.stmt(s.body);
        this.loops.pop();
        this.label(step);
        if (s.step) this.expr(s.step);
        this.emit(`j ${top}`, s.line);
        this.label(end);
        this.scopes.pop();
        return;
      }
      case "return":
        if (s.e && this.fn.ret === "void") this.err(s.line, `"${this.fn.name}" is void, so it cannot return a value`);
        if (!s.e && this.fn.ret === "int") this.err(s.line, `"${this.fn.name}" returns int, so "return" needs a value`);
        if (s.e) this.expr(s.e);
        this.emit(`j .Lret_${this.fn.name}`, s.line);
        return;
      case "break": case "continue": {
        const l = this.loops[this.loops.length - 1];
        if (!l) this.err(s.line, `"${s.k}" can only be used inside a loop`);
        this.emit(`j ${s.k === "break" ? l.brk : l.cont}`, s.line);
        return;
      }
    }
  }

  private push(line: number) { this.emit("addi sp, sp, -4", line); this.emit("sw a0, 0(sp)", line); }
  private pop(reg: string, line: number) { this.emit(`lw ${reg}, 0(sp)`, line); this.emit("addi sp, sp, 4", line); }

  /** Emit `a0 = x op y` where x and y are registers. */
  private arith(op: string, x: string, y: string, line: number) {
    if (Object.hasOwn(ARITH, op)) return this.emit(`${ARITH[op]} a0, ${x}, ${y}`, line);
    switch (op) {
      case "<": return this.emit(`slt a0, ${x}, ${y}`, line);
      case ">": return this.emit(`slt a0, ${y}, ${x}`, line);
      case "<=": this.emit(`slt a0, ${y}, ${x}`, line); return this.emit("xori a0, a0, 1", line);
      case ">=": this.emit(`slt a0, ${x}, ${y}`, line); return this.emit("xori a0, a0, 1", line);
      case "==": this.emit(`sub a0, ${x}, ${y}`, line); return this.emit("seqz a0, a0", line);
      case "!=": this.emit(`sub a0, ${x}, ${y}`, line); return this.emit("snez a0, a0", line);
    }
    return this.err(line, `Operator "${op}" is not supported`);
  }

  /** Evaluate an expression. The result is left in a0. */
  private expr(e: Expr) {
    switch (e.k) {
      case "num": this.emit(`li a0, ${e.v}`, e.line); return;
      case "var": this.emit(`lw a0, ${this.lookup(e.name, e.line).off}(s0)`, e.line); return;
      case "unary":
        this.expr(e.e);
        this.emit(e.op === "-" ? "neg a0, a0" : e.op === "!" ? "seqz a0, a0" : "not a0, a0", e.line);
        return;
      case "bin":
        this.expr(e.l);
        this.push(e.line);
        this.expr(e.r);
        this.pop("t0", e.line);
        this.arith(e.op, "t0", "a0", e.line);
        return;
      case "logic": {
        const short = this.fresh(e.op === "&&" ? "false" : "true"), end = this.fresh("endlogic");
        this.expr(e.l);
        this.emit(`${e.op === "&&" ? "beqz" : "bnez"} a0, ${short}`, e.line);
        this.expr(e.r);
        this.emit("snez a0, a0", e.line);
        this.emit(`j ${end}`, e.line);
        this.label(short);
        this.emit(`li a0, ${e.op === "&&" ? 0 : 1}`, e.line);
        this.label(end);
        return;
      }
      case "assign": {
        const slot = this.lookup(e.name, e.line);
        this.expr(e.e);
        if (e.op !== "=") {
          this.push(e.line);
          this.emit(`lw a0, ${slot.off}(s0)`, e.line);
          this.pop("t0", e.line);
          this.arith(e.op.slice(0, -1), "a0", "t0", e.line);
        }
        this.emit(`sw a0, ${slot.off}(s0)`, e.line);
        return;
      }
      case "incdec": {
        const slot = this.lookup(e.name, e.line);
        const d = e.op === "++" ? 1 : -1;
        this.emit(`lw a0, ${slot.off}(s0)`, e.line);
        if (e.prefix) {
          this.emit(`addi a0, a0, ${d}`, e.line);
          this.emit(`sw a0, ${slot.off}(s0)`, e.line);
        } else {
          this.emit(`addi t0, a0, ${d}`, e.line);
          this.emit(`sw t0, ${slot.off}(s0)`, e.line);
        }
        return;
      }
      case "call": {
        const want = Object.hasOwn(BUILTINS, e.name) ? 1 : this.sigs.get(e.name);
        if (want === undefined) this.err(e.line, `Function "${e.name}" is not defined`);
        if (e.args.length !== want) this.err(e.line, `"${e.name}" takes ${want} argument${want === 1 ? "" : "s"}, but ${e.args.length} ${e.args.length === 1 ? "was" : "were"} given`);
        for (const a of e.args) {
          this.expr(a);
          this.push(e.line);
        }
        for (let i = e.args.length - 1; i >= 0; i--) this.pop(`a${i}`, e.line);
        if (Object.hasOwn(BUILTINS, e.name)) {
          this.emit(`li a7, ${BUILTINS[e.name]}`, e.line);
          this.emit("ecall", e.line);
        } else this.emit(`jal ra, ${e.name}`, e.line);
        return;
      }
    }
  }
}
