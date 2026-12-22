import { CompileError } from "./lexer";
import type { Expr } from "./parser";
import { sizeOf } from "./types";

/** The value of a constant integer expression as 32 bits, or null if the expression is not constant. */
export function constEval(e: Expr): number | null {
  return fold(e)?.v ?? null;
}

/** A constant with its signedness, which decides how it divides, shifts and compares. */
function fold(e: Expr): { v: number; u: boolean } | null {
  const int = (v: number, u = false) => ({ v: v | 0, u });
  switch (e.k) {
    case "num": return int(e.v, !!e.unsigned);
    case "sizeofT": return int(sizeOf(e.t), true);
    case "unary": {
      const x = fold(e.e);
      return x === null ? null : e.op === "-" ? int(-x.v, x.u) : e.op === "~" ? int(~x.v, x.u) : int(x.v === 0 ? 1 : 0);
    }
    case "cond": {
      const c = fold(e.cond), a = fold(e.a), b = fold(e.b);
      return c === null || a === null || b === null ? null : int((c.v !== 0 ? a : b).v, a.u || b.u);
    }
    case "logic": {
      const l = fold(e.l), r = fold(e.r);
      return l === null || r === null ? null : int(e.op === "&&" ? +(l.v !== 0 && r.v !== 0) : +(l.v !== 0 || r.v !== 0));
    }
    case "bin": {
      const a = fold(e.l), b = fold(e.r);
      if (a === null || b === null) return null;
      const u = a.u || b.u;
      const l = u ? a.v >>> 0 : a.v, r = u ? b.v >>> 0 : b.v;
      switch (e.op) {
        case "+": return int(l + r, u);
        case "-": return int(l - r, u);
        case "*": return int(Math.imul(l, r), u);
        case "/": case "%":
          if (r === 0) throw new CompileError(e.line, 1, "Division by zero in a constant expression");
          return int(e.op === "/" ? Math.trunc(l / r) : l % r, u);
        case "&": return int(l & r, u);
        case "|": return int(l | r, u);
        case "^": return int(l ^ r, u);
        case "<<": return int(a.v << (b.v & 31), a.u);
        case ">>": return int(a.u ? a.v >>> (b.v & 31) : a.v >> (b.v & 31), a.u);
        case "<": return int(+(l < r));
        case ">": return int(+(l > r));
        case "<=": return int(+(l <= r));
        case ">=": return int(+(l >= r));
        case "==": return int(+(l === r));
        case "!=": return int(+(l !== r));
      }
      return null;
    }
    default: return null;
  }
}
