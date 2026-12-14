import { CompileError, lex, type Token } from "./lexer";

export type Expr =
  | { k: "num"; v: number; line: number }
  | { k: "var"; name: string; line: number }
  | { k: "call"; name: string; args: Expr[]; line: number }
  | { k: "unary"; op: "-" | "!" | "~"; e: Expr; line: number }
  | { k: "bin"; op: string; l: Expr; r: Expr; line: number }
  | { k: "logic"; op: "&&" | "||"; l: Expr; r: Expr; line: number }
  | { k: "assign"; op: string; name: string; e: Expr; line: number }
  | { k: "incdec"; op: "++" | "--"; prefix: boolean; name: string; line: number };

export interface DeclItem { name: string; init: Expr | null; line: number }
export type Stmt =
  | { k: "decl"; items: DeclItem[]; line: number }
  | { k: "expr"; e: Expr; line: number }
  | { k: "if"; cond: Expr; then: Stmt; els: Stmt | null; line: number }
  | { k: "while"; cond: Expr; body: Stmt; line: number }
  | { k: "for"; init: Stmt | null; cond: Expr | null; step: Expr | null; body: Stmt; line: number }
  | { k: "return"; e: Expr | null; line: number }
  | { k: "break"; line: number }
  | { k: "continue"; line: number }
  | { k: "block"; body: Stmt[]; line: number; endLine: number };

export interface Func { name: string; ret: "int" | "void"; params: string[]; body: Extract<Stmt, { k: "block" }>; line: number; endLine: number }

const LEVELS: string[][] = [["||"], ["&&"], ["|"], ["^"], ["&"], ["==", "!="], ["<", ">", "<=", ">="], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];
const ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^="]);

class Parser {
  private p = 0;
  constructor(private t: Token[]) {}

  private peek = (o = 0) => this.t[Math.min(this.p + o, this.t.length - 1)];
  private next = () => this.t[Math.min(this.p++, this.t.length - 1)];
  private is = (text: string, o = 0) => { const k = this.peek(o); return (k.kind === "op" || k.kind === "kw") && k.text === text; };
  private accept = (text: string) => (this.is(text) ? (this.next(), true) : false);
  private fail(msg: string, tok = this.peek()): never { throw new CompileError(tok.line, tok.col, msg); }
  private expect(text: string, why: string): Token {
    if (!this.is(text)) this.fail(`Expected "${text}" ${why}, found "${this.peek().text}"`);
    return this.next();
  }
  private ident(why: string): Token {
    if (this.peek().kind !== "id") this.fail(`Expected a name ${why}, found "${this.peek().text}"`);
    return this.next();
  }

  program(): Func[] {
    const funcs: Func[] = [];
    while (this.peek().kind !== "eof") funcs.push(this.func());
    return funcs;
  }

  private func(): Func {
    const first = this.peek();
    if (!this.is("int") && !this.is("void")) this.fail(`Expected "int" or "void" to start a function, found "${first.text}"`);
    const ret = this.next().text as "int" | "void";
    const name = this.ident("for the function");
    if (!this.is("(")) this.fail("Global variables are not supported yet. Put variables inside a function.", this.peek());
    this.next();
    const params: string[] = [];
    if (this.is("void") && this.is(")", 1)) this.next();
    else if (!this.is(")")) {
      do {
        this.expect("int", "for a parameter (only int parameters are supported so far)");
        params.push(this.ident("for the parameter").text);
      } while (this.accept(","));
    }
    this.expect(")", "after the parameters");
    if (params.length > 8) this.fail(`"${name.text}" has ${params.length} parameters. At most 8 are supported (they travel in registers a0 to a7).`, name);
    const body = this.block();
    return { name: name.text, ret, params, body, line: first.line, endLine: body.endLine };
  }

  private block(): Extract<Stmt, { k: "block" }> {
    const open = this.expect("{", "to start a block");
    const body: Stmt[] = [];
    while (!this.is("}")) {
      if (this.peek().kind === "eof") this.fail("This block is never closed. Add a } at its end.", open);
      body.push(this.stmt());
    }
    const close = this.next();
    return { k: "block", body, line: open.line, endLine: close.line };
  }

  private decl(): Stmt {
    const line = this.expect("int", "").line;
    const items: DeclItem[] = [];
    do {
      const nm = this.ident("for the variable");
      items.push({ name: nm.text, init: this.accept("=") ? this.expr() : null, line: nm.line });
    } while (this.accept(","));
    return { k: "decl", items, line };
  }

  private stmt(): Stmt {
    const t = this.peek();
    if (this.is("{")) return this.block();
    if (this.is("int")) { const d = this.decl(); this.expect(";", "after the declaration"); return d; }
    if (this.accept("if")) {
      this.expect("(", "after if");
      const cond = this.expr();
      this.expect(")", "after the condition");
      const then = this.stmt();
      return { k: "if", cond, then, els: this.accept("else") ? this.stmt() : null, line: t.line };
    }
    if (this.accept("while")) {
      this.expect("(", "after while");
      const cond = this.expr();
      this.expect(")", "after the condition");
      return { k: "while", cond, body: this.stmt(), line: t.line };
    }
    if (this.accept("for")) {
      this.expect("(", "after for");
      let init: Stmt | null = null;
      if (this.is("int")) init = this.decl();
      else if (!this.is(";")) init = { k: "expr", e: this.expr(), line: this.peek().line };
      this.expect(";", "after the for initialiser");
      const cond = this.is(";") ? null : this.expr();
      this.expect(";", "after the for condition");
      const step = this.is(")") ? null : this.expr();
      this.expect(")", "after the for header");
      return { k: "for", init, cond, step, body: this.stmt(), line: t.line };
    }
    if (this.accept("return")) {
      const e = this.is(";") ? null : this.expr();
      this.expect(";", "after return");
      return { k: "return", e, line: t.line };
    }
    if (this.accept("break")) { this.expect(";", "after break"); return { k: "break", line: t.line }; }
    if (this.accept("continue")) { this.expect(";", "after continue"); return { k: "continue", line: t.line }; }
    if (this.accept(";")) return { k: "block", body: [], line: t.line, endLine: t.line };
    const e = this.expr();
    this.expect(";", "after the statement");
    return { k: "expr", e, line: t.line };
  }

  private expr(): Expr {
    const l = this.binary(0);
    const t = this.peek();
    if (t.kind === "op" && ASSIGN.has(t.text)) {
      if (l.k !== "var") this.fail("The left side of an assignment must be a variable (pointers and arrays come in a later step)", t);
      this.next();
      return { k: "assign", op: t.text, name: l.name, e: this.expr(), line: t.line };
    }
    return l;
  }

  private binary(level: number): Expr {
    if (level === LEVELS.length) return this.unary();
    let l = this.binary(level + 1);
    while (this.peek().kind === "op" && LEVELS[level].includes(this.peek().text)) {
      const op = this.next();
      const r = this.binary(level + 1);
      l = op.text === "&&" || op.text === "||" ? { k: "logic", op: op.text, l, r, line: op.line } : { k: "bin", op: op.text, l, r, line: op.line };
    }
    return l;
  }

  private unary(): Expr {
    const t = this.peek();
    if (this.accept("-")) {
      const e = this.unary();
      return e.k === "num" ? { k: "num", v: -e.v | 0, line: t.line } : { k: "unary", op: "-", e, line: t.line };
    }
    if (this.accept("+")) return this.unary();
    if (this.accept("!")) return { k: "unary", op: "!", e: this.unary(), line: t.line };
    if (this.accept("~")) return { k: "unary", op: "~", e: this.unary(), line: t.line };
    if (this.is("++") || this.is("--")) {
      const op = this.next().text as "++" | "--";
      return { k: "incdec", op, prefix: true, name: this.ident(`after ${op}`).text, line: t.line };
    }
    const e = this.primary();
    if ((this.is("++") || this.is("--")) && e.k === "var") {
      const op = this.next().text as "++" | "--";
      return { k: "incdec", op, prefix: false, name: e.name, line: t.line };
    }
    return e;
  }

  private primary(): Expr {
    const t = this.next();
    if (t.kind === "num") return { k: "num", v: t.value, line: t.line };
    if (t.kind === "id") {
      if (!this.accept("(")) return { k: "var", name: t.text, line: t.line };
      const args: Expr[] = [];
      if (!this.is(")")) do args.push(this.expr()); while (this.accept(","));
      this.expect(")", "after the arguments");
      return { k: "call", name: t.text, args, line: t.line };
    }
    if (t.kind === "op" && t.text === "(") {
      const e = this.expr();
      this.expect(")", "to close the parenthesis");
      return e;
    }
    return this.fail(`Expected a value, found "${t.text}"`, t);
  }
}

export function parse(src: string): Func[] {
  return new Parser(lex(src)).program();
}
