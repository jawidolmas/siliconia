import { constEval } from "./consteval";
import { CompileError, lex, type Token } from "./lexer";
import { BOOL, CHAR, INT, SHORT, UCHAR, UINT, USHORT, VOID, array, defineStruct, incomplete, managed, ptr, reference, same, struct, typeName, type StructType, type Type } from "./types";

export type Expr =
  /** `true` and `false` carry `bool`, and `nullptr` carries `nil`. */
  | { k: "num"; v: number; line: number; unsigned?: boolean; bool?: boolean; nil?: boolean }
  /** `new T`, `new T(v)`, `new T[n]`. `zero` is set by empty parentheses. */
  /** `args` are what the constructor of a class is given. */
  | { k: "new"; t: Type; count: Expr | null; init: Expr | null; zero: boolean; args: Expr[]; line: number }
  /** `obj.name(args)`, or `p->name(args)`, which is read as `(*p).name(args)`. */
  | { k: "mcall"; obj: Expr; name: string; args: Expr[]; line: number }
  | { k: "delete"; e: Expr; array: boolean; line: number }
  | { k: "str"; s: string; line: number }
  | { k: "var"; name: string; line: number }
  | { k: "call"; name: string; args: Expr[]; line: number }
  | { k: "unary"; op: "-" | "!" | "~"; e: Expr; line: number }
  | { k: "bin"; op: string; l: Expr; r: Expr; line: number }
  | { k: "cond"; cond: Expr; a: Expr; b: Expr; line: number }
  | { k: "logic"; op: "&&" | "||"; l: Expr; r: Expr; line: number }
  | { k: "assign"; op: string; target: Expr; e: Expr; line: number }
  | { k: "incdec"; op: "++" | "--"; prefix: boolean; target: Expr; line: number }
  | { k: "addr"; e: Expr; line: number }
  | { k: "deref"; e: Expr; line: number }
  | { k: "index"; base: Expr; idx: Expr; line: number }
  /** `s.name`, or `p->name`, which is read as `(*p).name` with `arrow` set. */
  | { k: "member"; base: Expr; name: string; arrow: boolean; line: number }
  | { k: "cast"; to: Type; e: Expr; line: number }
  | { k: "sizeofT"; t: Type; line: number }
  | { k: "sizeofE"; e: Expr; line: number };

export type Init = { k: "expr"; e: Expr } | { k: "list"; items: Init[]; line: number };
/** `args` is set for `C c(1, 2);`. */
export interface DeclItem { name: string; type: Type; init: Init | null; line: number; static?: boolean; args?: Expr[] }
export type Stmt =
  | { k: "decl"; items: DeclItem[]; line: number }
  | { k: "expr"; e: Expr; line: number }
  | { k: "if"; cond: Expr; then: Stmt; els: Stmt | null; line: number }
  | { k: "while"; cond: Expr; body: Stmt; line: number }
  | { k: "do"; body: Stmt; cond: Expr; line: number }
  /** `case 3:` and `default:` stay in the body of their switch, as marks between its statements. */
  | { k: "case"; value: number | null; line: number }
  | { k: "switch"; e: Expr; body: Stmt[]; line: number }
  | { k: "for"; init: Stmt | null; cond: Expr | null; step: Expr | null; body: Stmt; line: number }
  | { k: "return"; e: Expr | null; line: number }
  | { k: "break"; line: number }
  | { k: "continue"; line: number }
  | { k: "block"; body: Stmt[]; line: number; endLine: number };

export interface Param { name: string; type: Type }
/** `body` is null for a prototype such as `int f(int);`. */
export interface MemberInit { name: string; args: Expr[]; line: number }
export interface Func { owner?: StructType; role?: "method" | "ctor" | "dtor"; inits?: MemberInit[]; name: string; ret: Type; params: Param[]; body: Extract<Stmt, { k: "block" }> | null; line: number; endLine: number }
export interface Unit { funcs: Func[]; globals: DeclItem[]; cpp?: boolean }

const LEVELS: string[][] = [["||"], ["&&"], ["|"], ["^"], ["&"], ["==", "!="], ["<", ">", "<=", ">="], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];
const ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>="]);
const TYPE_WORDS = ["int", "char", "void", "short", "long", "signed", "unsigned", "const", "bool"];
const elementOf = (t: Type): Type => (t.k === "array" ? elementOf(t.of) : t);
const LVALUES = new Set(["var", "deref", "index", "member"]);

class Parser {
  private p = 0;
  /** Member functions, collected as their classes are read. */
  private methods: Func[] = [];
  private structs = new Map<string, StructType>();
  /** Names given by `typedef`. They can only be written outside functions, so one table serves the whole file. */
  private typedefs = new Map<string, Type>();
  constructor(private t: Token[], private cpp = false) {}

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
  /** A name that stands for a type: from typedef, and in C++ also a struct's own name. */
  private typedefName = (o = 0) => this.peek(o).kind === "id" && this.isTypeName(this.peek(o).text);
  private isTypeName = (name: string) => this.typedefs.has(name) || (this.cpp && this.structs.has(name));
  private typeStart = (o = 0) => this.is("struct", o) || this.is("class", o) || this.typedefName(o) || TYPE_WORDS.some((w) => this.is(w, o));
  /** A variable, parameter or function may not reuse a type's name: `(name) * x` would then have two readings. */
  private notType(name: Token) {
    if (this.isTypeName(name.text)) this.fail(`"${name.text}" is the name of a type. Choose another name.`, name);
  }

  // ---- types and declarators
  private baseType(define = false): Type {
    while (this.accept("const")) { /* const is accepted and ignored */ }
    if (this.accept("struct") || this.accept("class")) {
      const s = this.structType(define);
      while (this.accept("const")) { /* ignored */ }
      return s;
    }
    if (this.typedefName()) {
      const name = this.next().text;
      const t = (this.typedefs.get(name) ?? this.structs.get(name))!;
      while (this.accept("const")) { /* ignored */ }
      return t;
    }
    const first = this.peek();
    const words: string[] = [];
    while (TYPE_WORDS.some((w) => this.is(w))) {
      const w = this.next().text;
      if (w !== "const") words.push(w);
    }
    return this.integerType(words, first);
  }
  /** Turn words such as `unsigned short int`, in any order, into a type. */
  private integerType(words: string[], at: Token): Type {
    if (!words.length) this.fail(`Expected a type (int, char, void or struct), found "${at.text}"`, at);
    const count = (w: string) => words.filter((x) => x === w).length;
    const bad = () => this.fail(`"${words.join(" ")}" is not a type`, at);
    if (count("long") > 1) this.fail("64-bit integers (long long) are not supported: the simulated machine is 32-bit", at);
    if (["int", "char", "void", "short", "signed", "unsigned"].some((w) => count(w) > 1)) bad();
    const u = count("unsigned") > 0;
    if (u && count("signed")) bad();
    if (count("bool")) return words.length === 1 ? BOOL : bad();
    if (count("void")) return words.length === 1 ? VOID : bad();
    if (count("char")) return count("int") || count("short") || count("long") ? bad() : u ? UCHAR : CHAR;
    if (count("short")) return count("long") ? bad() : u ? USHORT : SHORT;
    return u ? UINT : INT;
  }
  /** After the word `struct` or `class`: its name, and its definition where one is allowed. */
  private structType(define: boolean): StructType {
    const keyword = this.t[this.p - 1];
    const word = keyword.text;
    const name = this.peek().kind === "id" ? this.next() : null;
    if (!name && !this.is("{")) this.fail(`Expected a name after ${word}, like ${word} Node, found "${this.peek().text}"`);
    let s = name ? this.structs.get(name.text) : undefined;
    if (!s) {
      s = struct(name?.text ?? "");
      if (name) this.structs.set(name.text, s);
    }
    if (this.is(":")) this.fail("Inheritance is not supported yet");
    if (!this.is("{")) return s;
    const at = name ?? keyword;
    const label = name ? `${word} ${name.text}` : `This ${word}`;
    if (!define) this.fail(`Define a ${word} outside any function, then use it by its name`, at);
    if (s.size) this.fail(`${label} is defined twice`, at);
    const open = this.next();
    const members: { name: string; type: Type }[] = [];
    const cls = { name: name?.text ?? "", methods: new Set<string>(), private: new Set<string>(), ctor: false, dtor: false };
    /** Where each member function starts. Its body is read once the whole class is known. */
    const later: { at: number; role: "method" | "ctor" | "dtor"; name: string; ret: Type; hidden: boolean }[] = [];
    let hidden = word === "class";
    const has = (n: string) => members.some((m) => m.name === n) || cls.methods.has(n);
    while (!this.accept("}")) {
      if (this.peek().kind === "eof") this.fail(`This ${word} is never closed. Add }; at its end.`, open);
      if (this.cpp && (this.is("public") || this.is("private"))) {
        hidden = this.next().text === "private";
        this.expect(":", "after public or private");
        continue;
      }
      const dtor = this.cpp && this.accept("~");
      if (dtor || (this.cpp && this.peek().text === cls.name && this.is("(", 1))) {
        if (!name) this.fail("A class needs a name to have a constructor or destructor", at);
        const tok = this.ident(dtor ? "of the class after ~" : "of the constructor");
        if (tok.text !== cls.name) this.fail(`A destructor is written ~${cls.name}()`, tok);
        const role = dtor ? "dtor" : "ctor";
        if (cls[role]) this.fail(dtor ? `${label} has two destructors` : `${label} has two constructors. Overloading is not supported yet.`, tok);
        cls[role] = true;
        later.push({ at: this.p, role, name: dtor ? `~${cls.name}` : cls.name, ret: VOID, hidden });
        this.skipFunction(tok);
        continue;
      }
      if (!this.typeStart()) this.fail(`Expected a type for a ${word} member, found "${this.peek().text}"`);
      const base = this.baseType();
      const save = this.p;
      const t = this.stars(base);
      const isRef = this.cpp && this.accept("&");
      if (this.cpp && this.peek().kind === "id" && this.is("(", 1)) {
        const tok = this.next();
        if (!name) this.fail("A struct needs a name to have member functions", at);
        if (isRef) this.fail("Returning a reference is not supported yet. Return a pointer.", tok);
        if (has(tok.text)) this.fail(`${label} has two members called "${tok.text}". Overloading is not supported yet.`, tok);
        cls.methods.add(tok.text);
        if (hidden) cls.private.add(tok.text);
        later.push({ at: this.p, role: "method", name: tok.text, ret: t, hidden });
        this.skipFunction(tok);
        continue;
      }
      this.p = save;
      do {
        const d = this.declarator(base);
        if (d.type.k === "array" && d.type.n < 0) this.fail(`The member "${d.name.text}" needs a size`, d.name);
        if (has(d.name.text)) this.fail(`${label} has two members called "${d.name.text}"`, d.name);
        if (this.cpp && this.is("=")) this.fail("Give a member its first value in a constructor, not in the class", d.name);
        members.push({ name: d.name.text, type: d.type });
        if (hidden) cls.private.add(d.name.text);
      } while (this.accept(","));
      this.expect(";", "after the member");
    }
    if (!members.length && !this.cpp) this.fail(`${label} needs at least one member`, at);
    defineStruct(s, members);
    // An object with no data still takes one byte, so that it has an address of its own.
    if (!members.length) s.size = 1;
    // A class whose members need constructing or destroying gets the missing function written for it.
    const needs = (k: "ctor" | "dtor") => members.some((m) => { let t = m.type; while (t.k === "array") t = t.of; return t.k === "struct" && !!t.cls?.[k]; });
    const implicit = (["ctor", "dtor"] as const).filter((k) => !cls[k] && needs(k));
    implicit.forEach((k) => { cls[k] = true; });
    if (cls.methods.size || cls.private.size || cls.ctor || cls.dtor) s.cls = cls;
    const end = this.p;
    for (const k of implicit) {
      const fn = `${cls.name}::${k === "ctor" ? "" : "~"}${cls.name}`;
      this.methods.push({ owner: s, role: k, inits: [], name: fn, ret: VOID, params: [], body: { k: "block", body: [], line: at.line, endLine: at.line }, line: at.line, endLine: at.line });
    }
    for (const m of later) {
      this.p = m.at;
      this.methods.push(this.member(s, m.role, `${cls.name}::${m.name}`, m.ret));
    }
    this.p = end;
    return s;
  }
  /** Skip a member function's parameters and body, to be read later. */
  private skipFunction(name: Token) {
    let depth = 0;
    for (;;) {
      const t = this.next();
      if (t.kind === "eof") this.fail(`"${name.text}" is never closed`, name);
      if (t.kind !== "op") continue;
      if (depth === 0 && t.text === ";") this.fail(`Write the body of "${name.text}" inside the class`, name);
      if (t.text === "{") depth++;
      else if (t.text === "}" && --depth === 0) return;
    }
  }
  private member(owner: StructType, role: "method" | "ctor" | "dtor", name: string, ret: Type): Func {
    const tok = this.t[this.p - 1];
    const params = this.paramList();
    if (role === "dtor" && params.length) this.fail("A destructor takes no parameters", tok);
    if (params.length > 7) this.fail(`"${name}" can take at most 7 parameters: "this" uses one register`, tok);
    if (params.some((p) => p.name === "")) this.fail(`Every parameter of "${name}" needs a name`, tok);
    if (role === "method") this.accept("const");
    const inits: MemberInit[] = [];
    if (role === "ctor" && this.accept(":")) {
      do {
        const m = this.ident("of a member to initialise");
        this.expect("(", "after the member's name");
        inits.push({ name: m.text, args: this.args(), line: m.line });
      } while (this.accept(","));
    }
    const body = this.block();
    return { owner, role, inits, name, ret, params, body, line: tok.line, endLine: body.endLine };
  }
  /** After "(": the arguments and the ")". */
  private args(): Expr[] {
    const args: Expr[] = [];
    if (!this.is(")")) do args.push(this.expr()); while (this.accept(","));
    this.expect(")", "after the arguments");
    return args;
  }
  /** After the word `typedef`: a type, then one or more names for it, each with its own `*` and `[n]`. */
  private typedef() {
    if (!this.typeStart()) this.fail(`Expected a type after typedef, found "${this.peek().text}"`);
    const base = this.baseType(true);
    do {
      const t = this.stars(base);
      const name = this.ident("for the new type");
      if (this.is("(")) this.fail("Function types and function pointers are not supported", name);
      const type = this.suffix(t, name);
      if (type.k === "array" && type.n < 0) this.fail(`The type "${name.text}" needs a size`, name);
      const have = this.typedefs.get(name.text);
      if (have && !same(have, type)) this.fail(`"${name.text}" is already the name of a different type`, name);
      if (type.k === "struct" && !type.tag) type.alias ??= name.text;
      this.typedefs.set(name.text, type);
    } while (this.accept(","));
    this.expect(";", "after the typedef");
  }
  private stars(base: Type): Type {
    let t = base;
    while (this.accept("*")) { t = ptr(t); while (this.accept("const")) { /* ignored */ } }
    return t;
  }
  /** `int`, `char *`, `void **`: a type with no name, as in a cast or sizeof. */
  private typeName(): Type {
    return this.stars(this.baseType());
  }
  /** Optional `[n]` or `[]` after a declared name. Returns the array type, or the type unchanged. */
  private suffix(t: Type, name: Token): Type {
    const sizes: number[] = [];
    while (this.accept("[")) {
      let n = -1;
      if (!this.is("]")) {
        const at = this.peek();
        const v = constEval(this.expr());
        if (v === null) this.fail("An array size must be a constant number such as 10", at);
        if (v <= 0) this.fail(`The array "${name.text}" must have at least one element`, at);
        n = v;
      }
      this.expect("]", "to close the array size");
      if (n < 0 && sizes.length) this.fail(`Only the first size of "${name.text}" can be left empty`);
      sizes.push(n);
    }
    return sizes.reduceRight((inner, n) => array(inner, n), t);
  }
  /** After the `*`s: an `&` makes the name a C++ reference. */
  private refMark(): boolean {
    if (this.is("&&")) this.fail("&& references are not supported");
    if (!this.is("&")) return false;
    if (!this.cpp) this.fail("References (&) are C++. Switch the language to C++ to use them.");
    this.next();
    return true;
  }
  private refTo(t: Type, name: Token): Type {
    if (t.k === "void") this.fail(`"${name.text}" cannot be a reference to void`, name);
    if (t.k === "array" || this.is("[")) this.fail("References to arrays and arrays of references are not supported", name);
    return reference(t);
  }
  private declarator(base: Type, refOk = false): { name: Token; type: Type } {
    const t = this.stars(base);
    const isRef = this.refMark();
    if (isRef && !refOk) this.fail("A struct member cannot be a reference yet. Use a pointer.");
    const name = this.ident("for the variable");
    const type = isRef ? this.refTo(t, name) : this.suffix(t, name);
    if (type.k === "void") this.fail(`"${name.text}" cannot be void. Use void * for a pointer to anything.`, name);
    if (type.k === "array" && elementOf(type).k === "void") this.fail(`"${name.text}" cannot be an array of void`, name);
    if (incomplete(type)) this.fail(`"${name.text}" uses a struct that is not defined yet. Define it first, or declare a pointer to it.`, name);
    return { name, type };
  }
  private init(): Init | null {
    return this.accept("=") ? this.initValue() : null;
  }
  private initValue(): Init {
    if (!this.is("{")) return { k: "expr", e: this.expr() };
    const open = this.next();
    const items: Init[] = [];
    while (!this.is("}")) {
      items.push(this.initValue());
      if (!this.accept(",")) break;
    }
    this.expect("}", "to close the initialiser list");
    return { k: "list", items, line: open.line };
  }
  private declList(base: Type): DeclItem[] {
    const items: DeclItem[] = [];
    do {
      const { name, type } = this.declarator(base, true);
      this.notType(name);
      let args: Expr[] | undefined;
      if (this.cpp && managed(type) && this.accept("(")) {
        if (this.is(")")) this.fail(`"${name.text}()" would declare a function. Write "${name.text};" to make an object.`, name);
        args = this.args();
      }
      items.push({ name: name.text, type, init: this.init(), line: name.line, args });
    } while (this.accept(","));
    return items;
  }

  // ---- top level
  program(): Unit {
    const funcs: Func[] = [], globals: DeclItem[] = [];
    while (this.peek().kind !== "eof") {
      if (this.accept("typedef")) { this.typedef(); continue; }
      this.accept("static");
      const start = this.peek();
      if (!this.typeStart()) this.fail(`Expected a type (int, char or void) to start a declaration, found "${start.text}"`);
      const base = this.baseType(true);
      if (base.k === "struct" && this.accept(";")) continue;
      if (this.cpp && base.k === "struct" && this.is(":")) this.fail("Define member functions inside the class");
      const save = this.p;
      const t = this.stars(base);
      const isRef = this.refMark();
      const name = this.ident("for the function or variable");
      if (this.cpp && this.is(":")) this.fail("Define member functions inside the class", name);
      this.notType(name);
      if (this.is("(")) {
        if (isRef) this.fail("Returning a reference is not supported yet. Return a pointer.", name);
        if (t.k === "array") this.fail(`"${name.text}" cannot return an array. Return a pointer to its first element.`, name);
        funcs.push(this.func(t, name, start.line));
      }
      else {
        this.p = save;
        globals.push(...this.declList(base));
        this.expect(";", "after the global declaration");
      }
    }
    return { funcs: [...this.methods, ...funcs], globals };
  }

  private paramList(): Param[] {
    this.expect("(", "before the parameters");
    const params: Param[] = [];
    if (this.is("void") && this.is(")", 1)) this.next();
    else if (!this.is(")")) {
      do {
        if (!this.typeStart()) this.fail(`Expected a type for a parameter (int, char, or a pointer), found "${this.peek().text}"`);
        let type = this.stars(this.baseType());
        const isRef = this.refMark();
        if (this.peek().kind === "id") this.notType(this.peek());
        const ptok = this.peek();
        const pname = ptok.kind === "id" ? this.next().text : "";
        if (isRef) type = this.refTo(type, ptok);
        if (this.accept("[")) {
          if (!this.is("]")) constEval(this.expr());
          this.expect("]", "to close the array parameter");
          // `int m[][3]` is a pointer to rows of 3: only the first size is dropped.
          type = ptr(this.suffix(type, this.peek()));
        }
        // A parameter of an array type, as in `int f(Row r)`, is a pointer to the first element.
        if (type.k === "array") type = ptr(type.of);
        if (type.k === "void") this.fail("A parameter cannot be void. Use void * for a pointer to anything.");
        params.push({ name: pname, type });
      } while (this.accept(","));
    }
    this.expect(")", "after the parameters");
    return params;
  }

  private func(ret: Type, name: Token, line: number): Func {
    const params = this.paramList();
    if (params.length > 8) this.fail(`"${name.text}" has ${params.length} parameters. At most 8 are supported (they travel in registers a0 to a7).`, name);
    if (this.accept(";")) return { name: name.text, ret, params, body: null, line, endLine: line };
    if (params.some((p) => p.name === "")) this.fail(`Every parameter of "${name.text}" needs a name in a function definition`, name);
    const body = this.block();
    return { name: name.text, ret, params, body, line, endLine: body.endLine };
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

  private decl(): Extract<Stmt, { k: "decl" }> {
    const line = this.peek().line;
    return { k: "decl", items: this.declList(this.baseType()), line };
  }

  private stmt(): Stmt {
    const t = this.peek();
    if (this.is("{")) return this.block();
    if (this.is("typedef")) this.fail("Write typedef outside any function");
    if (this.accept("static")) {
      const d = this.decl();
      d.items.forEach((i) => { i.static = true; });
      this.expect(";", "after the declaration");
      return d;
    }
    if (this.typeStart()) { const d = this.decl(); this.expect(";", "after the declaration"); return d; }
    if (this.is("case") || this.is("default")) this.fail(`"${t.text}" must stand directly inside the braces of a switch`);
    if (this.accept("do")) {
      const body = this.stmt();
      this.expect("while", "after the body of do");
      this.expect("(", "after while");
      const cond = this.expr();
      this.expect(")", "after the condition");
      this.expect(";", "after do ... while (...)");
      return { k: "do", body, cond, line: t.line };
    }
    if (this.accept("switch")) return this.switchStmt(t);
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
      if (this.typeStart()) init = this.decl();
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

  private switchStmt(t: Token): Stmt {
    this.expect("(", "after switch");
    const e = this.expr();
    this.expect(")", "after the switch value");
    const open = this.expect("{", "to start the body of the switch");
    const body: Stmt[] = [];
    while (!this.accept("}")) {
      const at = this.peek();
      if (at.kind === "eof") this.fail("This switch is never closed. Add a } at its end.", open);
      if (this.accept("case")) {
        const v = constEval(this.expr());
        if (v === null) this.fail("A case value must be a constant such as 3 or 'a'", at);
        this.expect(":", "after the case value");
        body.push({ k: "case", value: v, line: at.line });
      } else if (this.accept("default")) {
        this.expect(":", "after default");
        body.push({ k: "case", value: null, line: at.line });
      } else if (this.typeStart() || this.is("static")) this.fail("Put braces around a case that declares a variable: case 1: { int x; ... }");
      else body.push(this.stmt());
    }
    return { k: "switch", e, body, line: t.line };
  }

  // ---- expressions
  private lvalue(e: Expr, tok: Token): Expr {
    if (e.k === "var" && e.name === "this") this.fail('"this" cannot be changed', tok);
    if (!LVALUES.has(e.k)) this.fail("The left side of an assignment must be a variable, a dereference like *p, or an element like a[i]", tok);
    return e;
  }

  private ternary(): Expr {
    const c = this.binary(0);
    const q = this.peek();
    if (!this.accept("?")) return c;
    const a = this.expr();
    this.expect(":", "in the ? : expression");
    return { k: "cond", cond: c, a, b: this.ternary(), line: q.line };
  }

  private expr(): Expr {
    const l = this.ternary();
    const t = this.peek();
    if (t.kind === "op" && ASSIGN.has(t.text)) {
      this.lvalue(l, t);
      this.next();
      return { k: "assign", op: t.text, target: l, e: this.expr(), line: t.line };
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
      return e.k === "num" ? { k: "num", v: -e.v | 0, unsigned: e.unsigned, line: t.line } : { k: "unary", op: "-", e, line: t.line };
    }
    if (this.accept("+")) return this.unary();
    if (this.accept("!")) return { k: "unary", op: "!", e: this.unary(), line: t.line };
    if (this.accept("~")) return { k: "unary", op: "~", e: this.unary(), line: t.line };
    if (this.accept("*")) return { k: "deref", e: this.unary(), line: t.line };
    if (this.accept("&")) return { k: "addr", e: this.unary(), line: t.line };
    if (this.is("++") || this.is("--")) {
      const op = this.next().text as "++" | "--";
      const target = this.unary();
      if (!LVALUES.has(target.k)) this.fail(`${op} needs a variable, *p or a[i] to change`, t);
      return { k: "incdec", op, prefix: true, target, line: t.line };
    }
    if (this.accept("sizeof")) {
      if (this.is("(") && this.typeStart(1)) {
        this.next();
        const ty = this.typeName();
        this.expect(")", "after the type in sizeof");
        if (incomplete(ty)) this.fail(`The size of ${typeName(ty)} is not known: it is not defined yet`, t);
        return { k: "sizeofT", t: ty, line: t.line };
      }
      return { k: "sizeofE", e: this.unary(), line: t.line };
    }
    if (this.accept("new")) return this.newExpr(t);
    if (this.accept("delete")) {
      const array = this.accept("[");
      if (array) this.expect("]", "after delete[");
      return { k: "delete", e: this.unary(), array, line: t.line };
    }
    if (this.is("(") && this.typeStart(1)) {
      this.next();
      const to = this.typeName();
      this.expect(")", "after the type in a cast");
      return { k: "cast", to, e: this.unary(), line: t.line };
    }
    return this.postfix();
  }

  private newExpr(at: Token): Expr {
    if (!this.typeStart()) this.fail(`Expected a type after new, found "${this.peek().text}"`);
    const t = this.stars(this.baseType());
    let count: Expr | null = null, init: Expr | null = null, zero = false, args: Expr[] = [];
    const built = managed(t);
    if (this.accept("[")) {
      count = this.expr();
      this.expect("]", "to close the element count");
      if (this.is("[")) this.fail("new with more than one [ ] is not supported");
    }
    if (built && this.accept("(")) args = this.args();
    else if (this.accept("(")) {
      if (!this.is(")")) init = this.expr();
      if (this.is(",")) this.fail("Constructors with several arguments are not supported yet");
      this.expect(")", "after the initial value");
      zero = init === null;
    } else if (this.is("{")) this.fail("Braces after new are not supported. Use ( ).");
    if (count && init) this.fail("An array made by new[] cannot take a value in ( ). Use () to zero it.", at);
    if (t.k === "void" || t.k === "array" || incomplete(t)) this.fail(`new cannot make a ${typeName(t)}`, at);
    if (count && args.length) this.fail("An array made by new[] uses the constructor that takes nothing", at);
    return { k: "new", t, count, init, zero, args, line: at.line };
  }

  private postfix(): Expr {
    let e = this.primary();
    for (;;) {
      const t = this.peek();
      if (this.accept("[")) {
        const idx = this.expr();
        this.expect("]", "to close the index");
        e = { k: "index", base: e, idx, line: t.line };
      } else if (this.accept(".")) {
        const name = this.ident("of the member after .").text;
        e = this.cpp && this.accept("(") ? { k: "mcall", obj: e, name, args: this.args(), line: t.line } : { k: "member", base: e, name, arrow: false, line: t.line };
      } else if (this.accept("->")) {
        const name = this.ident("of the member after ->").text;
        const obj: Expr = { k: "deref", e, line: t.line };
        e = this.cpp && this.accept("(") ? { k: "mcall", obj, name, args: this.args(), line: t.line } : { k: "member", base: obj, name, arrow: true, line: t.line };
      } else if ((this.is("++") || this.is("--")) && LVALUES.has(e.k)) {
        const op = this.next().text as "++" | "--";
        e = { k: "incdec", op, prefix: false, target: e, line: t.line };
      } else return e;
    }
  }

  private primary(): Expr {
    const t = this.next();
    if (t.kind === "num") return { k: "num", v: t.value, unsigned: t.unsigned, line: t.line };
    if (t.kind === "str") {
      let s = t.str ?? "";
      while (this.peek().kind === "str") s += this.next().str ?? "";
      return { k: "str", s, line: t.line };
    }
    if (t.kind === "kw" && (t.text === "true" || t.text === "false")) return { k: "num", v: t.text === "true" ? 1 : 0, bool: true, line: t.line };
    if (t.kind === "kw" && t.text === "this") return { k: "var", name: "this", line: t.line };
    if (t.kind === "kw" && t.text === "nullptr") return { k: "num", v: 0, nil: true, line: t.line };
    if (t.kind === "id") {
      if (t.text === "NULL") return { k: "num", v: 0, line: t.line };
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

export function parse(src: string, cpp = false): Unit {
  return { ...new Parser(lex(src, cpp), cpp).program(), cpp };
}
