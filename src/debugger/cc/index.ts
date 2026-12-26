import { assemble, type AsmLine, type Program } from "../asm";
import { CodeGen } from "./codegen";
import { parse } from "./parser";

export { CompileError } from "./lexer";

export interface CompileResult {
  program: Program;
  /** The generated assembly, each line tagged with the C line it came from. */
  asm: AsmLine[];
  functions: { name: string; line: number; endLine: number; address: number }[];
}

export type Language = "c" | "cpp";

/** Compile a C-subset or C++-subset program to RV32IM. Throws CompileError (bad C) or AsmError (a limit such as branch range). */
export function compile(source: string, language: Language = "c"): CompileResult {
  // The built-ins need no headers. Blank the include lines, so pasted programs work and line numbers stay.
  const unit = parse(source.replace(/^[ \t]*#[ \t]*include\b.*$/gm, ""), language === "cpp");
  const gen = new CodeGen(unit);
  const asm = gen.generate();
  const program = assemble(asm);
  if (gen.data.length) program.data = gen.data;
  if (gen.rodata.length) program.rodata = gen.rodata;
  const at = (label: string) => program.labels[label];
  program.debug = {
    globals: gen.globalVars,
    funcs: gen.funcVars.map((f) => ({
      name: f.name,
      frameAt: at(f.frameAt),
      bodyAt: at(f.bodyAt),
      leaveAt: at(f.leaveAt),
      vars: f.vars.map((v) => ({ ...v.info, from: at(v.from), to: at(v.to) })),
    })),
  };
  return {
    program,
    asm,
    functions: unit.funcs.filter((f) => f.body).map((f) => ({ name: f.name, line: f.line, endLine: f.endLine, address: program.labels[f.name] })),
  };
}
