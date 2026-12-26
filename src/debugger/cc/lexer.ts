export class CompileError extends Error {
  constructor(public line: number, public col: number, msg: string) {
    super(`Line ${line}: ${msg}`);
  }
}

export type TokKind = "num" | "str" | "id" | "kw" | "op" | "eof";
export interface Token { kind: TokKind; text: string; value: number; line: number; col: number; str?: string; unsigned?: boolean }

const KEYWORDS = new Set(["int", "char", "void", "const", "sizeof", "if", "else", "while", "for", "return", "break", "continue", "struct", "unsigned", "signed", "short", "long", "static", "switch", "case", "default", "do", "typedef"]);
/** C features that are planned but not built yet. They get a clear message instead of a confusing syntax error. */
const LATER = new Set(["float", "double", "union", "enum", "goto"]);
/** Words that are keywords only in C++ mode, so they stay ordinary names in C. */
const CPP_KEYWORDS = new Set(["bool", "true", "false", "nullptr", "new", "delete"]);
const CPP_LATER = new Set(["class", "this", "public", "private", "protected", "virtual", "override", "template", "typename", "operator", "namespace", "using", "auto", "try", "catch", "throw", "friend", "constexpr"]);
const NO_LIBRARY = new Set(["std", "cout", "cin", "endl"]);
const OPS3 = ["<<=", ">>="];
const OPS2 = ["->", "==", "!=", "<=", ">=", "&&", "||", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<", ">>"];
const OPS1 = "+-*/%<>=!&|^~(){}[];,.?:";
const ESCAPES: Record<string, number> = { n: 10, t: 9, r: 13, "0": 0, "\\": 92, "'": 39, '"': 34 };

export function lex(src: string, cpp = false): Token[] {
  const toks: Token[] = [];
  let i = 0, line = 1, lineStart = 0;
  const err = (msg: string, at = i): never => { throw new CompileError(line, at - lineStart + 1, msg); };
  const push = (kind: TokKind, text: string, value: number, at: number) => toks.push({ kind, text, value, line, col: at - lineStart + 1 });

  while (i < src.length) {
    const c = src[i];
    if (c === "\n") { line++; i++; lineStart = i; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (c === "/" && src[i + 1] === "*") {
      const startLine = line;
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") { line++; lineStart = i + 1; }
        i++;
      }
      if (i >= src.length) throw new CompileError(startLine, 1, "This comment is never closed. Add */ at its end.");
      i += 2;
      continue;
    }
    if (/\d/.test(c)) {
      const at = i;
      const m = /^(0[xX][0-9a-fA-F]+|\d+)/.exec(src.slice(i))!;
      i += m[0].length;
      if (src[i] === "." && /\d/.test(src[i + 1] ?? "")) err("Numbers with a decimal point are not supported: this compiler has no float or double", at);
      // `u` makes a number unsigned; `l` changes nothing here, where long and int are the same size.
      const suffix = /^(?:[uU][lL]?|[lL][uU]?)?/.exec(src.slice(i))![0];
      i += suffix.length;
      if (/\w/.test(src[i] ?? "")) err(`"${src.slice(at, i + 1)}" is not a valid number`, at);
      const hexLit = /^0[xX]/.test(m[0]);
      const v = Number(m[0]);
      const u = /u/i.test(suffix) || (hexLit && v > 2147483647);
      if (v > (u || hexLit ? 0xffffffff : 2147483647)) err(`${m[0]} does not fit in ${u ? "an unsigned int" : "an int. Add u for an unsigned number"}`, at);
      toks.push({ kind: "num", text: src.slice(at, i), value: v | 0, line, col: at - lineStart + 1, unsigned: u });
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const at = i;
      while (i < src.length && /\w/.test(src[i])) i++;
      const word = src.slice(at, i);
      if (LATER.has(word)) err(`"${word}" is not supported yet. This compiler handles integer types, void, pointers, structs and arrays so far.`, at);
      if (cpp && CPP_LATER.has(word)) err(`"${word}" is not supported in C++ mode yet`, at);
      if (cpp && NO_LIBRARY.has(word)) err(`"${word}" is not available: there is no C++ standard library here. Use print_int, print_str or putchar.`, at);
      push(KEYWORDS.has(word) || (cpp && CPP_KEYWORDS.has(word)) ? "kw" : "id", word, 0, at);
      continue;
    }
    if (c === '"') {
      const at = i;
      let text = "";
      i++;
      while (i < src.length && src[i] !== '"') {
        if (src[i] === "\n") err("This string is not closed on its line. Add a \" at its end.", at);
        if (src[i] === "\\") {
          const e = src[i + 1] ?? "";
          if (!Object.hasOwn(ESCAPES, e)) err(`Unknown escape \\${e}`, i);
          text += String.fromCharCode(ESCAPES[e]);
          i += 2;
        } else text += src[i++];
      }
      if (i >= src.length) err("This string is never closed. Add a \" at its end.", at);
      i++;
      toks.push({ kind: "str", text: src.slice(at, i), value: 0, line, col: at - lineStart + 1, str: text });
      continue;
    }
    if (c === "'") {
      const at = i;
      let v: number;
      if (src[i + 1] === "\\") {
        const e = src[i + 2];
        if (!Object.hasOwn(ESCAPES, e ?? "")) err(`Unknown escape \\${e ?? ""}`, at);
        v = ESCAPES[e];
        i += 3;
      } else if (src[i + 1] && src[i + 1] !== "'" && src[i + 1] !== "\n") {
        v = src.charCodeAt(i + 1);
        i += 2;
      } else return err("This character literal is empty or broken", at);
      if (src[i] !== "'") err("A character literal holds exactly one character", at);
      i++;
      push("num", src.slice(at, i), v, at);
      continue;
    }
    const three = src.slice(i, i + 3);
    if (OPS3.includes(three)) { push("op", three, 0, i); i += 3; continue; }
    const two = src.slice(i, i + 2);
    if (OPS2.includes(two)) { push("op", two, 0, i); i += 2; continue; }
    if (OPS1.includes(c)) { push("op", c, 0, i); i++; continue; }
    err(`Unexpected character "${c}"`);
  }
  push("eof", "end of file", 0, i);
  return toks;
}
