import { CompileError } from "./lexer";
import type { Expr } from "./parser";
import { sizeOf } from "./types";

/** The value of a constant integer expression, or null if the expression is not constant. */
export function constEval(e: Expr): number | null {
  switch (e.k) {
    case "num": return e.v;
    case "sizeofT": return sizeOf(e.t);
    case "unary": {
      const v = constEval(e.e);
      return v === null ? null : e.op === "-" ? -v | 0 : e.op === "~" ? ~v : v === 0 ? 1 : 0;
    }
    case "logic": {
      const l = constEval(e.l), r = constEval(e.r);
      return l === null || r === null ? null : e.op === "&&" ? +(l !== 0 && r !== 0) : +(l !== 0 || r !== 0);
    }
    case "bin": {
      const l = constEval(e.l), r = constEval(e.r);
      if (l === null || r === null) return null;
      switch (e.op) {
        case "+": return (l + r) | 0;
        case "-": return (l - r) | 0;
        case "*": return Math.imul(l, r);
        case "/": case "%":
          if (r === 0) throw new CompileError(e.line, 1, "Division by zero in a constant expression");
          return e.op === "/" ? Math.trunc(l / r) | 0 : (l % r) | 0;
        case "&": return l & r;
        case "|": return l | r;
        case "^": return l ^ r;
        case "<<": return l << (r & 31);
        case ">>": return l >> (r & 31);
        case "<": return +(l < r);
        case ">": return +(l > r);
        case "<=": return +(l <= r);
        case ">=": return +(l >= r);
        case "==": return +(l === r);
        case "!=": return +(l !== r);
      }
      return null;
    }
    default: return null;
  }
}
